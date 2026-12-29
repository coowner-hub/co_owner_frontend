import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import { formatMoney } from '../../../../../shared/utils/money';
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_TONES,
  CampaignDetail,
  QUALITY_LABELS,
  QUALITY_TONES,
  RejectReason,
} from '../../../models/campaign.model';
import { CampaignsService } from '../../../services/campaigns.service';

/** Statuses a campaign can still be cancelled from (not once it is sending). */
const CANCELLABLE = ['DRAFT', 'PENDING_REVIEW', 'AWAITING_PAYMENT', 'SCHEDULED'];
/** Rejecting is possible while waiting for review or for payment. */
const REJECTABLE = ['PENDING_REVIEW', 'AWAITING_PAYMENT'];

export const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'OTHER', label: 'Other' },
];

type Action = 'approve' | 'reject' | 'pay' | 'cancel';

/** Review page for one campaign: details, preview, checks, tenant numbers and the decision. */
@Component({
  selector: 'app-campaign-review',
  standalone: true,
  imports: [DecimalPipe, ReactiveFormsModule, RouterLink],
  templateUrl: './campaign-review.html',
  styleUrl: './campaign-review.css',
})
export class CampaignReview {
  private readonly api = inject(CampaignsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly canDecide = this.auth.can('MESSAGING', 'EDIT');
  readonly canCancel = this.auth.can('MESSAGING', 'FULL');
  readonly canRecordPayment = this.auth.can('BILLING', 'EDIT');
  readonly qualityLabels = QUALITY_LABELS;
  readonly qualityTones = QUALITY_TONES;
  readonly paymentMethods = PAYMENT_METHODS;
  readonly formatMoney = formatMoney;
  readonly formatDateTime = formatDateTime;

  readonly campaign = signal<CampaignDetail | null>(null);
  readonly loadError = signal('');
  readonly reasons = signal<RejectReason[]>([]);
  readonly busy = signal<Action | null>(null);
  readonly actionError = signal('');
  readonly fieldErrors = signal<Record<string, string>>({});
  /** Which secondary form is open in the decision card. */
  readonly openForm = signal<'pay' | 'cancel' | null>(null);
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;
  private campaignId = '';

  readonly rejectForm = this.fb.group({
    reason: ['', Validators.required],
    note: ['', Validators.maxLength(500)],
  });
  readonly payForm = this.fb.group({
    method: ['UPI', Validators.required],
    referenceNo: ['', Validators.maxLength(150)],
  });
  readonly cancelForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
  });

  readonly status = computed(() => this.campaign()?.status ?? '');
  readonly isPending = computed(() => this.status() === 'PENDING_REVIEW');
  readonly canReject = computed(() => this.canDecide && REJECTABLE.includes(this.status()));
  readonly cancellable = computed(() => this.canCancel && CANCELLABLE.includes(this.status()));
  readonly awaitingPayment = computed(() => this.status() === 'AWAITING_PAYMENT');
  readonly passed = computed(() => this.campaign()?.checks.filter((c) => c.passed).length ?? 0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
    // "Next campaign in queue" reuses this component with a new id.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed(destroyRef))
      .subscribe((params) => {
        this.campaignId = params.get('id') ?? '';
        this.resetForms();
        this.load();
      });
    if (this.canDecide) {
      this.api.rejectReasons().subscribe({
        next: (reasons) => {
          this.reasons.set(reasons);
          if (reasons.length && !this.rejectForm.controls.reason.value) {
            this.rejectForm.controls.reason.setValue(reasons[0].key);
          }
        },
        error: () => this.reasons.set([]),
      });
    }
  }

  load(): void {
    this.loadError.set('');
    this.campaign.set(null);
    this.api.campaign(this.campaignId).subscribe({
      next: (c) => this.campaign.set(c),
      error: (err) => this.loadError.set(apiErrorMessage(err, 'Couldn’t load this campaign.')),
    });
  }

  private resetForms(): void {
    const firstReason = this.reasons()[0]?.key ?? '';
    this.rejectForm.reset({ reason: firstReason, note: '' });
    this.payForm.reset({ method: 'UPI', referenceNo: '' });
    this.cancelForm.reset();
    this.openForm.set(null);
    this.actionError.set('');
    this.fieldErrors.set({});
  }

  statusLabel(status: string): string {
    return CAMPAIGN_STATUS_LABELS[status as keyof typeof CAMPAIGN_STATUS_LABELS] ?? status;
  }

  statusTone(status: string): string {
    return CAMPAIGN_STATUS_TONES[status as keyof typeof CAMPAIGN_STATUS_TONES] ?? 'neutral';
  }

  /** The note is required when the reason is OTHER. */
  noteRequired(): boolean {
    return this.rejectForm.controls.reason.value === 'OTHER';
  }

  approve(): void {
    this.run(
      'approve',
      this.api.approve(this.campaignId),
      'Campaign approved. The owner gets a payment link by e-mail.',
    );
  }

  reject(): void {
    const { reason, note } = this.rejectForm.getRawValue();
    if (this.rejectForm.invalid || (this.noteRequired() && !note.trim())) {
      this.rejectForm.markAllAsTouched();
      if (this.noteRequired() && !note.trim()) {
        this.fieldErrors.set({ note: 'Write a note when the reason is “Other”.' });
      }
      return;
    }
    this.run(
      'reject',
      this.api.reject(this.campaignId, { reason, ...(note.trim() ? { note: note.trim() } : {}) }),
      'Campaign rejected. The owner was told why.',
    );
  }

  recordPayment(): void {
    if (this.payForm.invalid) {
      this.payForm.markAllAsTouched();
      return;
    }
    const { method, referenceNo } = this.payForm.getRawValue();
    this.run(
      'pay',
      this.api.markPaid(this.campaignId, {
        method,
        ...(referenceNo.trim() ? { referenceNo: referenceNo.trim() } : {}),
      }),
      'Payment recorded. The campaign is scheduled.',
    );
  }

  cancel(): void {
    if (this.cancelForm.invalid) {
      this.cancelForm.markAllAsTouched();
      return;
    }
    this.run(
      'cancel',
      this.api.cancel(this.campaignId, this.cancelForm.getRawValue().reason.trim()),
      'Campaign cancelled. Anything paid is kept as credit for the tenant.',
    );
  }

  private run(action: Action, call: ReturnType<CampaignsService['cancel']>, done: string): void {
    this.busy.set(action);
    this.actionError.set('');
    this.fieldErrors.set({});
    call.subscribe({
      next: () => {
        this.busy.set(null);
        this.showToast(done);
        this.resetForms();
        // The status, price and payment change; read them again.
        this.load();
      },
      error: (err) => {
        this.busy.set(null);
        this.fieldErrors.set(apiFieldErrors(err));
        this.actionError.set(apiErrorMessage(err, 'That didn’t work. Try again.'));
      },
    });
  }

  next(): void {
    const id = this.campaign()?.nextCampaignId;
    if (id) this.router.navigate(['/super-admin/messaging/campaigns', id]);
  }

  private showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
