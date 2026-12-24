import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDate, formatDateTime } from '../../../../../shared/utils/date-format';
import { saveFile } from '../../../../../shared/utils/download';
import { formatMoney, toAmount } from '../../../../../shared/utils/money';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PAYMENT_STATUS_LABELS,
  PaymentDetail as Detail,
  PaymentLink,
  PaymentMethod,
  PaymentStatus,
} from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';

type Action = 'verify' | 'reject' | 'refund' | null;

export function paymentTone(status: PaymentStatus | string): string {
  return (
    {
      PENDING: 'warning',
      SUCCESS: 'success',
      FAILED: 'danger',
      REFUNDED: 'neutral',
      PARTIALLY_REFUNDED: 'info',
    }[status] ?? 'neutral'
  );
}

/** One payment: verify or reject it, send a payment link, refund it, and its invoice. */
@Component({
  selector: 'app-payment-detail',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './payment-detail.html',
  styleUrl: '../billing.css',
})
export class PaymentDetail {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly paymentId = input.required<string>();
  readonly closed = output<void>();
  /** The payment changed, so lists and counts should reload. */
  readonly changed = output<void>();
  readonly notify = output<{ message: string; error?: boolean }>();

  readonly statusLabels: Partial<Record<string, string>> = PAYMENT_STATUS_LABELS;
  readonly methodLabels: Partial<Record<string, string>> = PAYMENT_METHOD_LABELS;
  readonly methods = PAYMENT_METHODS;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly tone = paymentTone;

  readonly canEdit = this.auth.can('BILLING', 'EDIT');
  readonly canRefund = this.auth.can('BILLING', 'FULL');

  readonly detail = signal<Detail | null>(null);
  readonly loadError = signal('');
  readonly busy = signal(false);
  readonly action = signal<Action>(null);
  readonly link = signal<PaymentLink | null>(null);
  readonly notifyTenant = signal(true);

  readonly notesForm = this.fb.group({ notes: ['', Validators.maxLength(500)] });
  readonly refundForm = this.fb.group({
    full: [true],
    amount: [0, [Validators.min(0.01)]],
    method: ['UPI' as PaymentMethod, Validators.required],
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
    referenceNo: [''],
    refundedAt: [''],
  });

  constructor() {
    effect(() => {
      const id = this.paymentId();
      this.detail.set(null);
      this.action.set(null);
      this.link.set(null);
      this.load(id);
    });
  }

  load(id = this.paymentId()): void {
    this.loadError.set('');
    this.api.payment(id).subscribe({
      next: (d) => this.detail.set(d),
      error: (err) => this.loadError.set(apiErrorMessage(err, 'Couldn’t load this payment.')),
    });
  }

  /** What's left to refund. */
  refundable(d: Detail): number {
    return Math.max(0, toAmount(d.amount) - toAmount(d.refundedAmount));
  }

  ask(action: Action): void {
    this.notesForm.reset();
    const d = this.detail();
    this.refundForm.reset({
      full: true,
      amount: d ? this.refundable(d) : 0,
      method: (PAYMENT_METHODS as string[]).includes(d?.method ?? '')
        ? (d!.method as PaymentMethod)
        : 'UPI',
      reason: '',
      referenceNo: '',
      refundedAt: '',
    });
    this.action.set(action);
  }

  private done(message: string): void {
    this.busy.set(false);
    this.action.set(null);
    this.notify.emit({ message });
    this.changed.emit();
    this.load();
  }

  private failed(err: unknown, fallback: string): void {
    this.busy.set(false);
    this.notify.emit({ message: apiErrorMessage(err, fallback), error: true });
  }

  confirm(): void {
    const action = this.action();
    const d = this.detail();
    if (!action || !d || this.busy()) return;

    if (action === 'refund') {
      const v = this.refundForm.getRawValue();
      const max = this.refundable(d);
      if (this.refundForm.invalid || (!v.full && (v.amount <= 0 || v.amount > max))) {
        this.refundForm.markAllAsTouched();
        return;
      }
      this.busy.set(true);
      this.api
        .refund(d.id, {
          amount: v.full ? undefined : v.amount,
          method: v.method,
          reason: v.reason.trim(),
          referenceNo: v.referenceNo.trim() || null,
          refundedAt: v.refundedAt ? new Date(v.refundedAt).toISOString() : undefined,
        })
        .subscribe({
          next: () => this.done(v.full ? 'Payment refunded in full' : 'Partial refund recorded'),
          error: (err) => this.failed(err, 'Couldn’t record the refund.'),
        });
      return;
    }

    const notes = this.notesForm.getRawValue().notes.trim();
    if (action === 'reject' && notes.length < 3) {
      this.notesForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    const request =
      action === 'verify' ? this.api.verify(d.id, notes) : this.api.reject(d.id, notes);
    request.subscribe({
      next: () =>
        this.done(
          action === 'verify'
            ? 'Payment verified. The subscription has started.'
            : 'Payment rejected',
        ),
      error: (err) => this.failed(err, `Couldn’t ${action} this payment.`),
    });
  }

  rejectInvalid(): boolean {
    const c = this.notesForm.controls.notes;
    return c.touched && c.value.trim().length < 3;
  }

  createLink(): void {
    const d = this.detail();
    if (!d || this.busy()) return;
    this.busy.set(true);
    this.api.paymentLink(d.id, this.notifyTenant()).subscribe({
      next: (link) => {
        this.busy.set(false);
        this.link.set(link);
        this.notify.emit({
          message: link.reused
            ? 'This payment already had a link; here it is again.'
            : link.notified
              ? 'Payment link created and sent to the tenant'
              : 'Payment link created',
        });
      },
      error: (err) => this.failed(err, 'Couldn’t create a payment link.'),
    });
  }

  issueInvoice(): void {
    const d = this.detail();
    if (!d || this.busy()) return;
    this.busy.set(true);
    this.api.issueInvoice(d.id).subscribe({
      next: (inv) => this.done(`Invoice ${inv.invoiceNumber || ''} issued`.replace('  ', ' ')),
      error: (err) => this.failed(err, 'Couldn’t issue the invoice.'),
    });
  }

  pdf(invoiceId: string, number: string, open = false): void {
    this.api.invoicePdf(invoiceId).subscribe({
      next: (blob) => {
        if (open) {
          const url = URL.createObjectURL(blob);
          window.open(url, '_blank', 'noopener');
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } else {
          saveFile(blob, `${number || 'invoice'}.pdf`);
        }
      },
      error: (err) =>
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t get the invoice PDF.'),
          error: true,
        }),
    });
  }

  copy(text: string): void {
    navigator.clipboard?.writeText(text).then(
      () => this.notify.emit({ message: 'Copied' }),
      () =>
        this.notify.emit({
          message: 'Couldn’t copy. Select it and copy it yourself.',
          error: true,
        }),
    );
  }

  methodLabel(method: string): string {
    return this.methodLabels[method] ?? method ?? '—';
  }
}
