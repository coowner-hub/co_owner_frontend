import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { formatDate, formatDateTime, timeAgo } from '../../../../../shared/utils/date-format';
import { saveFile } from '../../../../../shared/utils/download';
import { formatMoney } from '../../../../../shared/utils/money';
import { STRONG_PASSWORD, generatePassword } from '../../../../../shared/utils/password';
import { initials } from '../../../data/super-admin.mock';
import { AuditLogEntry } from '../../../models/audit.model';
import { Notice } from '../../../models/notice.model';
import { Industry } from '../../../models/industry.model';
import { Plan } from '../../../models/plan.model';
import { ACCOUNT_STATUS_LABELS } from '../../../models/staff.model';
import {
  BRANCH_STATUS_LABELS,
  BranchCard,
  ImpersonationSession,
  ImpersonationStart,
  BranchSubscription,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentMethod,
  PaymentStatus,
  SUBSCRIPTION_STATUS_LABELS,
  TenantDetail as Detail,
  TenantNote,
  TenantPayment,
  TenantRow,
  UpdateTenantRequest,
} from '../../../models/tenant.model';
import { TenantsService } from '../../../services/tenants.service';
import { BillingService } from '../../../services/billing.service';
import { BranchAutopay, MANDATE_STATUS_LABELS, MandateStatus } from '../../../models/billing.model';
import { mandateLive, mandateTone } from '../../billing/billing-autopay/billing-autopay';
import { auditActor, auditChange, auditTarget, auditTone } from '../../../utils/audit-format';
import { BranchEditor } from '../branch-editor/branch-editor';
import { SubscriptionAction, SubscriptionDialog } from '../subscription-dialog/subscription-dialog';
import { GSTIN_MAX, PHONE } from '../tenant-forms';

export type { Notice };

export type DetailTab = 'overview' | 'branches' | 'payments' | 'notes' | 'activity' | 'sessions';

/** Sent with a view-as session: the API needs a reason, and staff aren't asked for one. */
export const VIEW_AS_REASON = 'Opened from the super admin console to view the tenant’s account';

const PAGE_SIZE = 20;
const NULLABLE: (keyof UpdateTenantRequest)[] = [
  'phone',
  'gstin',
  'panNumber',
  'address',
  'city',
  'state',
  'notes',
];

/** One tenant: profile, branches with their subscriptions, payments, internal notes, activity. */
@Component({
  selector: 'app-tenant-detail',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, BranchEditor, SubscriptionDialog],
  templateUrl: './tenant-detail.html',
  styleUrl: './tenant-detail.css',
})
export class TenantDetail {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantsApi = inject(TenantsService);
  private readonly billingApi = inject(BillingService);
  private readonly auth = inject(AuthService);

  readonly tenantId = input.required<string>();
  /** The list row, if opened from the list: has sign-in times the detail may not include. */
  readonly row = input<TenantRow | null>(null);
  readonly industries = input<Industry[]>([]);
  readonly plans = input<Plan[]>([]);
  readonly closed = output<void>();
  /** Something about the tenant changed, so the list and its counts should reload. */
  readonly changed = output<void>();
  readonly notify = output<Notice>();

  readonly initials = initials;
  readonly timeAgo = timeAgo;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly formatMoney = formatMoney;
  readonly statusLabels = ACCOUNT_STATUS_LABELS;
  readonly branchStatusLabels = BRANCH_STATUS_LABELS;
  readonly subStatusLabels = SUBSCRIPTION_STATUS_LABELS;
  readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;
  readonly paymentStatuses = Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[];
  readonly auditActor = auditActor;
  readonly auditTarget = auditTarget;
  readonly auditChange = auditChange;
  readonly auditTone = auditTone;

  readonly canEdit = this.auth.can('TENANTS', 'EDIT');
  readonly canManage = this.auth.can('TENANTS', 'FULL');
  readonly canBill = this.auth.can('BILLING', 'EDIT');
  readonly canCancel = this.auth.can('BILLING', 'FULL');

  readonly detail = signal<Detail | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly tab = signal<DetailTab>('overview');
  readonly busy = signal(false);

  readonly displayName = computed(() => {
    const d = this.detail();
    return d
      ? d.businessName || d.name
      : (this.row()?.businessName ?? this.row()?.name ?? 'Tenant');
  });

  readonly industryName = computed(() => {
    const d = this.detail();
    const code = d?.businessType;
    return (
      this.industries().find((i) => i.code === code)?.name ??
      d?.industry?.name ??
      this.row()?.industry?.name ??
      code ??
      '—'
    );
  });

  constructor() {
    // Reload from scratch whenever another tenant is opened in the same drawer.
    effect(() => {
      this.tenantId();
      untracked(() => this.reset());
    });
  }

  private reset(): void {
    this.detail.set(null);
    this.tab.set('overview');
    this.editing.set(false);
    this.ownerAction.set(null);
    this.newPassword.set(null);
    this.branchAction.set(null);
    this.payments.set(null);
    this.notes.set(null);
    this.activity.set(null);
    this.snapshot.set(null);
    this.deleteOpen.set(false);
    this.billingPanel.set(null);
    this.sessions.set(null);
    this.viewAs.set(null);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.tenantsApi.get(this.tenantId()).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load this tenant.'));
        this.loading.set(false);
      },
    });
  }

  setTab(tab: DetailTab): void {
    this.tab.set(tab);
    if (tab === 'payments' && !this.payments()) this.loadPayments(1);
    if (tab === 'notes' && !this.notes()) this.loadNotes(1);
    if (tab === 'activity' && !this.activity()) this.loadActivity(1);
    if (tab === 'sessions' && !this.sessions()) this.loadSessions();
    if (tab === 'branches') this.reloadBranches();
  }

  /** Reload the detail after a change and tell the list. */
  private refresh(message: string): void {
    this.notify.emit({ message });
    this.changed.emit();
    this.load();
    this.staleActivity();
  }

  private fail(err: unknown, fallback: string): void {
    this.notify.emit({ message: apiErrorMessage(err, fallback), error: true });
  }

  // ---------- Profile ----------

  readonly editing = signal(false);
  readonly editErrors = signal<Record<string, string>>({});

  readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.pattern(PHONE)]],
    businessName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    businessType: ['', [Validators.required]],
    gstin: ['', [Validators.maxLength(GSTIN_MAX)]],
    panNumber: ['', [Validators.maxLength(10)]],
    address: ['', [Validators.maxLength(255)]],
    city: ['', [Validators.minLength(2), Validators.maxLength(100)]],
    state: ['', [Validators.minLength(2), Validators.maxLength(100)]],
    notes: ['', [Validators.maxLength(2000)]],
  });

  profile(key: string): string {
    const value = this.detail()?.profile?.[key];
    return typeof value === 'string' && value ? value : '';
  }

  address(): string {
    const row = this.row();
    const parts = [
      this.profile('address'),
      this.profile('city') || row?.city,
      this.profile('state') || row?.state,
    ];
    return parts.filter(Boolean).join(', ') || '—';
  }

  startEdit(): void {
    const d = this.detail();
    if (!d) return;
    this.editErrors.set({});
    this.editForm.reset({
      name: d.name,
      email: d.email,
      phone: d.phone ?? '',
      businessName: d.businessName ?? this.profile('businessName'),
      businessType: d.businessType ?? this.profile('businessType'),
      gstin: this.profile('gstin'),
      panNumber: this.profile('panNumber'),
      address: this.profile('address'),
      city: this.profile('city') || (this.row()?.city ?? ''),
      state: this.profile('state') || (this.row()?.state ?? ''),
      notes: this.profile('notes'),
    });
    this.editing.set(true);
  }

  editInvalid(name: keyof typeof this.editForm.controls): boolean {
    const control = this.editForm.controls[name];
    return control.invalid && control.touched;
  }

  saveProfile(): void {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    if (this.busy()) return;
    const body: Record<string, string | null> = {};
    for (const [key, control] of Object.entries(this.editForm.controls)) {
      if (!control.dirty) continue;
      let value = control.value.trim();
      if (key === 'email') value = value.toLowerCase();
      if (key === 'gstin' || key === 'panNumber') value = value.toUpperCase();
      body[key] = !value && NULLABLE.includes(key as keyof UpdateTenantRequest) ? null : value;
    }
    if (!Object.keys(body).length) {
      this.editing.set(false);
      return;
    }
    this.busy.set(true);
    this.editErrors.set({});
    this.tenantsApi.update(this.tenantId(), body as UpdateTenantRequest).subscribe({
      next: () => {
        this.busy.set(false);
        this.editing.set(false);
        this.refresh('Tenant details saved');
      },
      error: (err) => {
        this.busy.set(false);
        this.editErrors.set(apiFieldErrors(err));
        this.fail(err, 'Couldn’t save the details.');
      },
    });
  }

  // ---------- Owner account: suspend, activate, reset password ----------

  /** The account action waiting for confirmation. */
  readonly ownerAction = signal<'suspend' | 'activate' | 'reset' | null>(null);
  /** Shown once after a reset. */
  readonly newPassword = signal<string | null>(null);

  readonly reasonForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
  });

  /** Reset: let the API generate the password, or set one ourselves. */
  readonly passwordForm = this.fb.group({
    mode: ['generate' as 'generate' | 'custom'],
    password: ['', [Validators.pattern(STRONG_PASSWORD), Validators.maxLength(128)]],
  });

  suggestPassword(): void {
    this.passwordForm.patchValue({ mode: 'custom', password: generatePassword() });
  }

  passwordInvalid(): boolean {
    const { mode, password } = this.passwordForm.getRawValue();
    return mode === 'custom' && (!password || this.passwordForm.controls.password.invalid);
  }

  askOwner(action: 'suspend' | 'activate' | 'reset'): void {
    this.reasonForm.reset();
    this.passwordForm.reset({ mode: 'generate', password: '' });
    this.newPassword.set(null);
    this.ownerAction.set(action);
  }

  reasonInvalid(): boolean {
    const control = this.reasonForm.controls.reason;
    return control.invalid && control.touched;
  }

  confirmOwner(): void {
    const action = this.ownerAction();
    if (!action || this.busy()) return;
    const id = this.tenantId();

    if (action === 'reset') {
      const { mode, password } = this.passwordForm.getRawValue();
      if (this.passwordInvalid()) {
        this.passwordForm.markAllAsTouched();
        return;
      }
      this.busy.set(true);
      this.tenantsApi.resetPassword(id, mode === 'custom' ? password : undefined).subscribe({
        next: (res) => {
          this.busy.set(false);
          this.ownerAction.set(null);
          this.newPassword.set(res.temporaryPassword || null);
          this.notify.emit({ message: 'Password reset. The owner has been signed out.' });
          this.staleActivity();
        },
        error: (err) => {
          this.busy.set(false);
          this.fail(err, 'Couldn’t reset the password.');
        },
      });
      return;
    }

    if (this.reasonForm.invalid) {
      this.reasonForm.markAllAsTouched();
      return;
    }
    const reason = this.reasonForm.getRawValue().reason.trim();

    const request =
      action === 'suspend'
        ? this.tenantsApi.suspend(id, reason)
        : this.tenantsApi.activate(id, reason);
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.ownerAction.set(null);
        this.refresh(
          action === 'suspend'
            ? `${this.displayName()} suspended. Everyone in it has been signed out.`
            : `${this.displayName()} reactivated`,
        );
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, `Couldn’t ${action} this tenant.`);
      },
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

  // ---------- Branches ----------

  readonly subDialog = signal<{ branch: BranchCard; action: SubscriptionAction } | null>(null);
  /** `{ branch: null }` adds a branch. */
  readonly branchEditor = signal<{ branch: BranchCard | null } | null>(null);
  readonly branchAction = signal<{ branch: BranchCard; action: 'suspend' | 'activate' } | null>(
    null,
  );

  readonly branchReasonForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
  });

  openSubscription(branch: BranchCard, action: SubscriptionAction): void {
    this.subDialog.set({ branch, action });
  }

  subscriptionDone(message: string): void {
    this.subDialog.set(null);
    this.refresh(message);
  }

  branchSaved(message: string): void {
    this.branchEditor.set(null);
    this.refresh(message);
  }

  askBranch(branch: BranchCard, action: 'suspend' | 'activate'): void {
    this.branchReasonForm.reset();
    this.branchAction.set({ branch, action });
  }

  branchReasonInvalid(): boolean {
    const control = this.branchReasonForm.controls.reason;
    return control.invalid && control.touched;
  }

  confirmBranch(): void {
    const pending = this.branchAction();
    if (!pending || this.busy()) return;
    if (this.branchReasonForm.invalid) {
      this.branchReasonForm.markAllAsTouched();
      return;
    }
    const reason = this.branchReasonForm.getRawValue().reason.trim();
    const { branch, action } = pending;
    const request =
      action === 'suspend'
        ? this.tenantsApi.suspendBranch(branch.id, reason)
        : this.tenantsApi.activateBranch(branch.id, reason);
    this.run(
      request,
      action === 'suspend' ? `${branch.name} suspended` : `${branch.name} reactivated`,
      `Couldn’t ${action} this branch.`,
      () => this.branchAction.set(null),
    );
  }

  resume(branch: BranchCard): void {
    this.run(
      this.tenantsApi.resume(branch.id),
      `${branch.name} will renew as normal`,
      'Couldn’t undo the cancellation.',
    );
  }

  cancelScheduled(branch: BranchCard): void {
    this.run(
      this.tenantsApi.cancelScheduledChange(branch.id),
      `Scheduled change for ${branch.name} cancelled`,
      'Couldn’t cancel the scheduled change.',
    );
  }

  private run(
    request: Observable<unknown>,
    success: string,
    failure: string,
    after?: () => void,
  ): void {
    if (this.busy()) return;
    this.busy.set(true);
    request.subscribe({
      next: () => {
        this.busy.set(false);
        after?.();
        this.refresh(success);
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, failure);
      },
    });
  }

  cycleLabel(sub: BranchSubscription): string {
    return (
      { MONTHLY: 'Monthly', YEARLY: 'Yearly', TRIAL: 'Trial' }[sub.billingCycle] ?? sub.billingCycle
    );
  }

  isTrial(sub: BranchSubscription | null): boolean {
    return !!sub && (sub.billingCycle === 'TRIAL' || sub.status === 'TRIAL');
  }

  /** A paid period can be renewed unless the next one is already paid or a payment is pending. */
  canRenew(branch: BranchCard): boolean {
    const { current, upcoming, pending, pastDue } = branch.subscription;
    if (upcoming || pending) return false;
    if (pastDue) return true;
    return !!current && !this.isTrial(current) && current.status !== 'CANCELLED';
  }

  /** A running trial can be extended; an expired one reopens only if the branch has nothing else. */
  canExtendTrial(branch: BranchCard): boolean {
    const { current, pastDue, pending, upcoming } = branch.subscription;
    if (current) return this.isTrial(current);
    return !pastDue && !pending && !upcoming;
  }

  scheduledCycle(sub: BranchSubscription): string {
    if (!sub.scheduledBillingCycle) return '';
    return sub.scheduledBillingCycle === 'YEARLY' ? ' (yearly)' : ' (monthly)';
  }

  canCancelPlan(branch: BranchCard): boolean {
    const { current, pastDue, pending } = branch.subscription;
    if (current) return !current.cancelAtPeriodEnd && current.status !== 'CANCELLED';
    return !!(pastDue || pending);
  }

  branchBadge(status: string): string {
    return status === 'ACTIVE'
      ? 'badge-success'
      : status === 'SUSPENDED'
        ? 'badge-danger'
        : 'badge-neutral';
  }

  subBadge(status: string): string {
    return (
      {
        ACTIVE: 'badge-success',
        TRIAL: 'badge-info',
        PENDING: 'badge-warning',
        PAST_DUE: 'badge-danger',
        SUSPENDED: 'badge-danger',
      }[status] ?? 'badge-neutral'
    );
  }

  // ---------- Payments ----------

  readonly payments = signal<TenantPayment[] | null>(null);
  readonly paymentsMeta = signal<PaginationMeta | null>(null);
  readonly paymentsLoading = signal(false);
  readonly paymentsError = signal('');
  readonly paymentFilter = signal<PaymentStatus | ''>('');

  loadPayments(page: number): void {
    this.paymentsLoading.set(true);
    this.paymentsError.set('');
    this.tenantsApi
      .payments(this.tenantId(), { page, limit: PAGE_SIZE, status: this.paymentFilter() })
      .subscribe({
        next: ({ data, meta }) => {
          this.payments.set(data);
          this.paymentsMeta.set(meta);
          this.paymentsLoading.set(false);
        },
        error: (err) => {
          this.paymentsError.set(apiErrorMessage(err, 'Couldn’t load payments.'));
          this.paymentsLoading.set(false);
        },
      });
  }

  setPaymentFilter(value: string): void {
    this.paymentFilter.set(value as PaymentStatus | '');
    this.loadPayments(1);
  }

  methodLabel(method: string): string {
    return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method;
  }

  paymentBadge(status: PaymentStatus): string {
    return (
      { SUCCESS: 'badge-success', PENDING: 'badge-warning', FAILED: 'badge-danger' }[
        status as string
      ] ?? 'badge-neutral'
    );
  }

  paymentLabel(status: string): string {
    return (PAYMENT_STATUS_LABELS as Record<string, string>)[status] ?? status;
  }

  paymentPlan(payment: TenantPayment): string {
    return payment.subscription?.plan?.name ?? '—';
  }

  // ---------- Notes ----------

  readonly notes = signal<TenantNote[] | null>(null);
  readonly notesMeta = signal<PaginationMeta | null>(null);
  readonly notesLoading = signal(false);
  readonly notesError = signal('');
  readonly noteForm = this.fb.group({
    body: ['', [Validators.required, Validators.maxLength(2000)]],
  });

  loadNotes(page: number): void {
    this.notesLoading.set(true);
    this.notesError.set('');
    this.tenantsApi.notes(this.tenantId(), page, PAGE_SIZE).subscribe({
      next: ({ data, meta }) => {
        this.notes.update((list) => (page === 1 || !list ? data : [...list, ...data]));
        this.notesMeta.set(meta);
        this.notesLoading.set(false);
      },
      error: (err) => {
        this.notesError.set(apiErrorMessage(err, 'Couldn’t load notes.'));
        this.notesLoading.set(false);
      },
    });
  }

  addNote(): void {
    const body = this.noteForm.getRawValue().body.trim();
    if (!body || this.busy()) return;
    this.busy.set(true);
    this.tenantsApi.addNote(this.tenantId(), body).subscribe({
      next: () => {
        this.busy.set(false);
        this.noteForm.reset();
        this.notify.emit({ message: 'Note added' });
        this.loadNotes(1);
        this.staleActivity();
        this.detail.update((d) => (d ? { ...d, noteCount: d.noteCount + 1 } : d));
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, 'Couldn’t add the note.');
      },
    });
  }

  // ---------- Branch billing: reminders and autopay ----------

  readonly mandateLabels: Partial<Record<string, string>> = MANDATE_STATUS_LABELS;
  readonly mandateTone = mandateTone;
  readonly mandateLive = mandateLive;
  readonly canBillFull = this.auth.can('BILLING', 'FULL');

  /** The branch whose reminder or autopay panel is open. */
  readonly billingPanel = signal<{ branch: BranchCard; kind: 'remind' | 'autopay' } | null>(null);
  readonly remindChannel = signal<'BOTH' | 'EMAIL' | 'WHATSAPP'>('BOTH');
  readonly autopay = signal<BranchAutopay | null>(null);
  readonly autopayError = signal('');
  readonly autopayForm = this.fb.group({
    planCode: [''],
    billingCycle: ['MONTHLY' as 'MONTHLY' | 'YEARLY'],
  });
  readonly autopayCancelForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(500)]],
  });
  readonly autopayCancelling = signal(false);

  /** Refresh the branch cards from `GET /tenants/{id}/branches` when the tab opens. */
  reloadBranches(): void {
    const id = this.tenantId();
    this.tenantsApi.branches(id).subscribe({
      next: (branches) => {
        const d = this.detail();
        if (d && d.id === id && Array.isArray(branches)) this.detail.set({ ...d, branches });
      },
      // The detail already has the branches; a failed refresh changes nothing.
      error: () => undefined,
    });
  }

  openBilling(branch: BranchCard, kind: 'remind' | 'autopay'): void {
    this.branchAction.set(null);
    this.billingPanel.set({ branch, kind });
    if (kind === 'remind') {
      this.remindChannel.set('BOTH');
      return;
    }
    this.autopay.set(null);
    this.autopayError.set('');
    this.autopayCancelling.set(false);
    this.autopayCancelForm.reset();
    const current = branch.subscription.current;
    this.autopayForm.reset({
      planCode: current?.plan?.code ?? this.plans()[0]?.code ?? '',
      billingCycle: current?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
    });
    this.loadAutopay(branch.id);
  }

  loadAutopay(branchId: string): void {
    this.billingApi.branchAutopay(branchId).subscribe({
      next: (a) => this.autopay.set(a),
      error: (err) => this.autopayError.set(apiErrorMessage(err, 'Couldn’t load autopay.')),
    });
  }

  sendReminder(): void {
    const panel = this.billingPanel();
    if (!panel || this.busy()) return;
    this.busy.set(true);
    this.billingApi.remind(panel.branch.id, this.remindChannel()).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.billingPanel.set(null);
        const skipped = res.skipped.map((s) => `${s.channel}: ${s.reason}`).join('; ');
        this.notify.emit({
          message: `Reminder sent to ${panel.branch.name}${skipped ? `. Skipped ${skipped}` : ''}`,
        });
        this.staleActivity();
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, 'Couldn’t send the reminder.');
      },
    });
  }

  /** A trial or unpaid branch needs a plan and cycle for autopay. */
  autopayNeedsPlan(branch: BranchCard): boolean {
    const current = branch.subscription.current;
    return !current || current.billingCycle === 'TRIAL' || !current.plan?.code;
  }

  setupAutopay(): void {
    const panel = this.billingPanel();
    if (!panel || this.busy()) return;
    const { planCode, billingCycle } = this.autopayForm.getRawValue();
    const needsPlan = this.autopayNeedsPlan(panel.branch);
    if (needsPlan && !planCode) return;
    this.busy.set(true);
    this.billingApi
      .setupAutopay(panel.branch.id, needsPlan ? { planCode, billingCycle } : {})
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.emit({
            message: 'Autopay set up. Share the link with the tenant to authorise it.',
          });
          this.loadAutopay(panel.branch.id);
          this.staleActivity();
        },
        error: (err) => {
          this.busy.set(false);
          this.fail(err, 'Couldn’t set up autopay.');
        },
      });
  }

  cancelAutopay(): void {
    const panel = this.billingPanel();
    if (!panel || this.busy()) return;
    if (this.autopayCancelForm.invalid) {
      this.autopayCancelForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.billingApi
      .cancelAutopay(panel.branch.id, this.autopayCancelForm.getRawValue().reason.trim())
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.autopayCancelling.set(false);
          this.notify.emit({ message: 'Autopay cancelled. Renewal reminders start again.' });
          this.loadAutopay(panel.branch.id);
          this.staleActivity();
        },
        error: (err) => {
          this.busy.set(false);
          this.fail(err, 'Couldn’t cancel autopay.');
        },
      });
  }

  // ---------- View-as sessions ----------

  readonly sessions = signal<ImpersonationSession[] | null>(null);
  readonly sessionsError = signal('');
  readonly viewAs = signal<ImpersonationStart | null>(null);
  readonly ending = signal<string | null>(null);

  loadSessions(): void {
    this.sessionsError.set('');
    this.tenantsApi.impersonations(this.tenantId()).subscribe({
      next: (list) => this.sessions.set(list),
      error: (err) => this.sessionsError.set(apiErrorMessage(err, 'Couldn’t load the sessions.')),
    });
  }

  /** A 15-minute read-only owner token, for support to look at the tenant’s app. */
  startSession(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.tenantsApi.impersonate(this.tenantId(), VIEW_AS_REASON).subscribe({
      next: (start) => {
        this.busy.set(false);
        this.viewAs.set(start);
        this.notify.emit({ message: 'Read-only session started for 15 minutes' });
        this.loadSessions();
        this.staleActivity();
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, 'Couldn’t start a session.');
      },
    });
  }

  endSession(id: string): void {
    if (this.ending()) return;
    this.ending.set(id);
    this.tenantsApi.endImpersonation(id).subscribe({
      next: () => {
        this.ending.set(null);
        if (this.viewAs()?.sessionId === id) this.viewAs.set(null);
        this.notify.emit({ message: 'Session ended' });
        this.loadSessions();
      },
      error: (err) => {
        this.ending.set(null);
        this.fail(err, 'Couldn’t end the session.');
      },
    });
  }

  // ---------- Delete tenant ----------

  readonly deleteOpen = signal(false);
  readonly deleteForm = this.fb.group({
    confirmName: ['', Validators.required],
    reason: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500)]],
  });

  /** The name staff must type: the API checks it against the business name. */
  deleteName(): string {
    const d = this.detail();
    return (d?.businessName || d?.name || '').trim();
  }

  deleteNameMatches(): boolean {
    return this.deleteForm.controls.confirmName.value.trim() === this.deleteName();
  }

  askDelete(): void {
    this.ownerAction.set(null);
    this.snapshot.set(null);
    this.deleteForm.reset();
    this.deleteOpen.set(true);
  }

  confirmDelete(): void {
    if (this.busy()) return;
    if (this.deleteForm.invalid || !this.deleteNameMatches()) {
      this.deleteForm.markAllAsTouched();
      return;
    }
    const { reason } = this.deleteForm.getRawValue();
    const name = this.displayName();
    this.busy.set(true);
    this.tenantsApi.remove(this.tenantId(), this.deleteName(), reason.trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleteOpen.set(false);
        this.notify.emit({ message: `${name} deleted` });
        this.changed.emit();
        this.closed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, 'Couldn’t delete this tenant.');
      },
    });
  }

  // ---------- View as tenant ----------

  /** A fresh read-only copy of `GET /super-admin/tenants/{id}`, shown as the tenant's full details. */
  readonly snapshot = signal<Detail | null>(null);
  readonly snapshotLoading = signal(false);

  viewAsTenant(): void {
    if (this.snapshotLoading()) return;
    this.snapshotLoading.set(true);
    this.tenantsApi.get(this.tenantId()).subscribe({
      next: (detail) => {
        this.snapshotLoading.set(false);
        this.detail.set(detail);
        this.snapshot.set(detail);
        this.tab.set('overview');
      },
      error: (err) => {
        this.snapshotLoading.set(false);
        this.fail(err, 'Couldn’t load this tenant’s details.');
      },
    });
  }

  /** Every branch's current, upcoming, pending or past-due period, for the snapshot. */
  periods(branch: BranchCard): { label: string; sub: BranchSubscription }[] {
    const s = branch.subscription;
    const all: [string, BranchSubscription | null][] = [
      ['Current', s.current],
      ['Upcoming', s.upcoming],
      ['Awaiting payment', s.pending],
      ['Past due', s.pastDue],
    ];
    return all.flatMap(([label, sub]) => (sub ? [{ label, sub }] : []));
  }

  // ---------- Export ----------

  readonly exporting = signal(false);

  /** This tenant's row from the tenants CSV export (`GET /super-admin/tenants/export`). */
  exportData(): void {
    const d = this.detail();
    if (!d || this.exporting()) return;
    this.exporting.set(true);
    // The export takes the list's filters; the owner's e-mail narrows it to this tenant.
    this.tenantsApi.export({ search: d.email || d.businessName || d.name }).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const slug = this.displayName()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        saveFile(blob, `${slug || 'tenant'}-${new Date().toISOString().slice(0, 10)}.csv`);
        this.notify.emit({ message: 'Tenant exported as CSV' });
      },
      error: (err) => {
        this.exporting.set(false);
        this.fail(err, 'Couldn’t export this tenant.');
      },
    });
  }

  // ---------- Activity ----------

  /** Activity changed: reload it if it's showing, else on the next visit. */
  private staleActivity(): void {
    this.activity.set(null);
    if (this.tab() === 'activity') this.loadActivity(1);
  }

  readonly activity = signal<AuditLogEntry[] | null>(null);
  readonly activityMeta = signal<PaginationMeta | null>(null);
  readonly activityLoading = signal(false);
  readonly activityError = signal('');

  loadActivity(page: number): void {
    this.activityLoading.set(true);
    this.activityError.set('');
    this.tenantsApi.activity(this.tenantId(), page, PAGE_SIZE).subscribe({
      next: ({ data, meta }) => {
        this.activity.update((list) => (page === 1 || !list ? data : [...list, ...data]));
        this.activityMeta.set(meta);
        this.activityLoading.set(false);
      },
      error: (err) => {
        this.activityError.set(apiErrorMessage(err, 'Couldn’t load activity.'));
        this.activityLoading.set(false);
      },
    });
  }
}
