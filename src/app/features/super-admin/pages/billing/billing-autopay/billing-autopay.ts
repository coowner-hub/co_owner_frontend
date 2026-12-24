import { Component, inject, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDate, formatDateTime } from '../../../../../shared/utils/date-format';
import { formatMoney } from '../../../../../shared/utils/money';
import {
  AutopayMandate,
  MANDATE_STATUSES,
  MANDATE_STATUS_LABELS,
  MandateStatus,
} from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';

const PAGE_SIZE = 25;

export function mandateTone(status: MandateStatus): string {
  return {
    CREATED: 'warning',
    AUTHENTICATED: 'info',
    ACTIVE: 'success',
    PENDING: 'warning',
    HALTED: 'danger',
    CANCELLED: 'neutral',
    COMPLETED: 'neutral',
    EXPIRED: 'neutral',
  }[status];
}

/** Whether a mandate can still be cancelled. */
export function mandateLive(status: MandateStatus): boolean {
  return ['CREATED', 'AUTHENTICATED', 'ACTIVE', 'PENDING', 'HALTED'].includes(status);
}

/** Razorpay autopay mandates across branches. Set one up from the tenant's branch. */
@Component({
  selector: 'app-billing-autopay',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './billing-autopay.html',
  styleUrl: '../billing.css',
})
export class BillingAutopay {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly notify = output<{ message: string; error?: boolean }>();

  readonly statuses = MANDATE_STATUSES;
  readonly statusLabels: Partial<Record<string, string>> = MANDATE_STATUS_LABELS;
  readonly tone = mandateTone;
  readonly live = mandateLive;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly canCancel = this.auth.can('BILLING', 'FULL');

  readonly rows = signal<AutopayMandate[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly status = signal<MandateStatus | ''>('');
  readonly page = signal(1);

  /** The mandate whose cancel form is open. */
  readonly cancelling = signal<AutopayMandate | null>(null);
  readonly busy = signal(false);
  readonly cancelForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(500)]],
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.autopayList({ status: this.status(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta }) => {
        this.rows.set(data);
        this.meta.set(meta);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load autopay mandates.'));
        this.loading.set(false);
      },
    });
  }

  setStatus(value: string): void {
    this.status.set(value as MandateStatus | '');
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  askCancel(row: AutopayMandate): void {
    this.cancelForm.reset();
    this.cancelling.set(row);
  }

  confirmCancel(): void {
    const row = this.cancelling();
    if (!row || this.busy()) return;
    if (this.cancelForm.invalid) {
      this.cancelForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.api.cancelAutopay(row.branchId, this.cancelForm.getRawValue().reason.trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.cancelling.set(null);
        this.notify.emit({ message: 'Autopay cancelled. Renewal reminders start again.' });
        this.load();
      },
      error: (err) => {
        this.busy.set(false);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t cancel autopay.'),
          error: true,
        });
      },
    });
  }

  copy(text: string): void {
    navigator.clipboard?.writeText(text).then(
      () => this.notify.emit({ message: 'Link copied' }),
      () =>
        this.notify.emit({
          message: 'Couldn’t copy. Select it and copy it yourself.',
          error: true,
        }),
    );
  }
}
