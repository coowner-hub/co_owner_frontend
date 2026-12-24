import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { AuthService } from '../../../../core/services/auth.service';
import { PaginationMeta } from '../../../../core/models/api.model';
import { apiErrorMessage, apiFieldErrors } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { formatMoney, toAmount } from '../../../../shared/utils/money';
import { AuditLogEntry } from '../../models/audit.model';
import { Plan, PlanInput, TrialSettings } from '../../models/plan.model';
import { PlansService } from '../../services/plans.service';
import { auditActor, auditChange, auditTarget, auditTone } from '../../utils/audit-format';

type Billing = 'monthly' | 'yearly';

const MAX_PRICE = 99_999_999.99;
const MAX_LIMIT = 1_000_000_000;
const MAX_HIGHLIGHTS = 12;
const HISTORY_PAGE = 8;

/** The limits a plan can set, in display order. `null` on a plan means unlimited. */
const LIMITS = [
  { key: 'maxStaffSeats', label: 'Staff seats', unit: '' },
  { key: 'maxBillsPerMonth', label: 'Bills / month', unit: '' },
  { key: 'maxMessagesPerMonth', label: 'Messages / month', unit: '' },
  { key: 'storageLimitMb', label: 'Storage', unit: 'MB' },
] as const;

type LimitKey = (typeof LIMITS)[number]['key'];

/** Whole numbers 0 or more; blank means unlimited. */
const limitValidators = [Validators.min(0), Validators.max(MAX_LIMIT), Validators.pattern(/^\d*$/)];

@Component({
  selector: 'app-super-admin-plans',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './plans.html',
  styleUrl: './plans.css',
})
export class Plans {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly plansApi = inject(PlansService);
  private readonly auth = inject(AuthService);

  readonly limitFields = LIMITS;
  readonly maxHighlights = MAX_HIGHLIGHTS;
  readonly money = formatMoney;
  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;

  /** EDIT on billing creates and edits plans; FULL also archives, deletes and changes the trial. */
  readonly canEdit = this.auth.can('BILLING', 'EDIT');
  readonly canManage = this.auth.can('BILLING', 'FULL');

  // ---------- Plans ----------

  readonly plans = signal<Plan[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly showArchived = signal(false);
  readonly billing = signal<Billing>('monthly');

  readonly activePlans = computed(() => this.plans().filter((p) => p.isActive));
  readonly totalTenants = computed(() =>
    this.activePlans().reduce((sum, plan) => sum + plan.usage.tenants, 0),
  );

  /** Every feature key used by any plan, for the matrix rows and the editor's toggles. */
  readonly featureKeys = computed(() => {
    const keys = new Set<string>();
    for (const plan of this.plans()) Object.keys(plan.features ?? {}).forEach((k) => keys.add(k));
    return [...keys].sort();
  });

  constructor() {
    this.load();
    this.loadTrial();
    this.loadHistory();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.plansApi.list(this.showArchived()).subscribe({
      next: (plans) => {
        this.plans.set(plans);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load plans.'));
        this.loading.set(false);
      },
    });
  }

  toggleArchived(): void {
    this.showArchived.update((on) => !on);
    this.load();
  }

  /** Price for the selected period; `null` when the plan has no yearly price. */
  price(plan: Plan): string | null {
    return this.billing() === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
  }

  /** "Save 17%" when paying yearly costs less than 12 months. */
  yearlySaving(plan: Plan): number {
    const monthly = toAmount(plan.monthlyPrice) * 12;
    const yearly = toAmount(plan.yearlyPrice);
    if (!plan.yearlyPrice || !monthly || yearly >= monthly) return 0;
    return Math.round((1 - yearly / monthly) * 100);
  }

  tenantShare(plan: Plan): number {
    const total = this.totalTenants();
    return total ? Math.round((plan.usage.tenants / total) * 100) : 0;
  }

  limitText(value: number | null, unit = ''): string {
    if (value === null) return 'Unlimited';
    return `${value.toLocaleString('en-IN')}${unit ? ' ' + unit : ''}`;
  }

  /** "multi_branch" / "multiBranch" → "Multi branch". */
  featureLabel(key: string): string {
    const words = key
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_\-.]+/g, ' ')
      .trim()
      .toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  hasFeature(plan: Plan, key: string): boolean {
    return plan.features?.[key] === true;
  }

  /** Card bullets: the plan's highlights, else its limits, so a card is never blank. */
  cardLines(plan: Plan): string[] {
    if (plan.highlights.length) return plan.highlights;
    return LIMITS.map(
      (l) =>
        `${this.limitText(plan[l.key], l.unit)} ${l.label.toLowerCase().replace(' / ', ' per ')}`,
    );
  }

  // ---------- New / edit plan drawer ----------

  /** 'new' while creating, the plan while editing, null when closed. */
  readonly editorFor = signal<Plan | 'new' | null>(null);
  readonly editing = computed(() => {
    const target = this.editorFor();
    return target && target !== 'new' ? target : null;
  });
  readonly draftFeatures = signal<Record<string, boolean>>({});
  readonly newFeatureKey = signal('');
  readonly submitted = signal(false);
  readonly saving = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly form = this.fb.group({
    code: [
      '',
      [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(40),
        Validators.pattern(/^[A-Za-z0-9_]+$/),
      ],
    ],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    description: ['', Validators.maxLength(500)],
    monthlyPrice: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(MAX_PRICE),
    ]),
    yearlyPrice: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(MAX_PRICE),
    ]),
    maxStaffSeats: this.fb.control<number | null>(null, limitValidators),
    maxBillsPerMonth: this.fb.control<number | null>(null, limitValidators),
    maxMessagesPerMonth: this.fb.control<number | null>(null, limitValidators),
    storageLimitMb: this.fb.control<number | null>(null, limitValidators),
    sortOrder: this.fb.control<number>(0, [Validators.min(0), Validators.max(10000)]),
    isPopular: [false],
    highlights: this.fb.array<FormControl<string>>([]),
  });

  get highlights(): FormArray<FormControl<string>> {
    return this.form.controls.highlights;
  }

  openNew(): void {
    this.editorFor.set('new');
    this.resetEditor();
    this.form.controls.code.enable();
    this.form.reset({ sortOrder: (this.plans().at(-1)?.sortOrder ?? 0) + 1 });
    this.highlights.push(this.fb.control('', Validators.maxLength(120)));
    this.draftFeatures.set(Object.fromEntries(this.featureKeys().map((k) => [k, false])));
  }

  openEditor(plan: Plan): void {
    this.editorFor.set(plan);
    this.resetEditor();
    this.form.reset({
      code: plan.code,
      name: plan.name,
      description: plan.description ?? '',
      monthlyPrice: toAmount(plan.monthlyPrice),
      yearlyPrice: plan.yearlyPrice === null ? null : toAmount(plan.yearlyPrice),
      maxStaffSeats: plan.maxStaffSeats,
      maxBillsPerMonth: plan.maxBillsPerMonth,
      maxMessagesPerMonth: plan.maxMessagesPerMonth,
      storageLimitMb: plan.storageLimitMb,
      sortOrder: plan.sortOrder,
      isPopular: plan.isPopular,
    });
    // The code can't change after creation.
    this.form.controls.code.disable();
    plan.highlights.forEach((h) =>
      this.highlights.push(this.fb.control(h, Validators.maxLength(120))),
    );
    this.draftFeatures.set({
      ...Object.fromEntries(this.featureKeys().map((k) => [k, false])),
      ...(plan.features ?? {}),
    });
    if (!this.canEdit) this.form.disable();
  }

  private resetEditor(): void {
    this.submitted.set(false);
    this.saving.set(false);
    this.fieldErrors.set({});
    this.newFeatureKey.set('');
    this.highlights.clear();
    this.form.enable();
  }

  closeEditor(): void {
    this.editorFor.set(null);
  }

  /** Esc closes the top-most layer: the confirm dialog first, then the editor. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm()) this.confirm.set(null);
    else this.closeEditor();
  }

  toggleFeature(key: string): void {
    if (!this.canEdit) return;
    this.draftFeatures.update((features) => ({ ...features, [key]: !features[key] }));
  }

  draftFeatureKeys(): string[] {
    return Object.keys(this.draftFeatures()).sort();
  }

  /** Adds a feature key (included) to this plan; other plans see it as not included. */
  addFeatureKey(): void {
    const key = this.newFeatureKey().trim().replace(/\s+/g, '_');
    if (!key || key.length > 60) return;
    this.draftFeatures.update((features) => ({ ...features, [key]: true }));
    this.newFeatureKey.set('');
  }

  addHighlight(): void {
    if (this.highlights.length < MAX_HIGHLIGHTS) {
      this.highlights.push(this.fb.control('', Validators.maxLength(120)));
    }
  }

  removeHighlight(index: number): void {
    this.highlights.removeAt(index);
  }

  showError(control: AbstractControl): boolean {
    return control.invalid && (control.touched || this.submitted());
  }

  /** What changing the price or limits means for a plan people are already on. */
  readonly editWarning = computed(() => {
    const plan = this.editing();
    if (!plan || !plan.usage.branches) return '';
    return `${plan.usage.tenants} tenants (${plan.usage.branches} branches) are on this plan. Price and limit changes apply to new subscriptions only; they keep what they bought.`;
  });

  save(): void {
    const plan = this.editing();
    this.submitted.set(true);
    this.fieldErrors.set({});
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      this.focusFirstError();
      return;
    }

    const v = this.form.getRawValue();
    const body: PlanInput = {
      code: v.code.trim().toUpperCase(),
      name: v.name.trim(),
      description: v.description.trim() || null,
      monthlyPrice: Number(v.monthlyPrice),
      yearlyPrice: blankToNull(v.yearlyPrice),
      maxStaffSeats: blankToNull(v.maxStaffSeats),
      maxBillsPerMonth: blankToNull(v.maxBillsPerMonth),
      maxMessagesPerMonth: blankToNull(v.maxMessagesPerMonth),
      storageLimitMb: blankToNull(v.storageLimitMb),
      highlights: v.highlights.map((h) => h.trim()).filter(Boolean),
      features: this.draftFeatures(),
      isPopular: v.isPopular,
      sortOrder: Number(v.sortOrder) || 0,
    };

    this.saving.set(true);
    const { code, ...update } = body;
    const request = plan ? this.plansApi.update(plan.id, update) : this.plansApi.create(body);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.closeEditor();
        // Reload: making one plan "popular" clears the badge on the others.
        this.load();
        this.loadHistory();
        this.showToast(plan ? `${saved.name} plan saved` : `${saved.name} plan created`);
      },
      error: (err) => {
        this.saving.set(false);
        this.fieldErrors.set(apiFieldErrors(err));
        this.showToast(apiErrorMessage(err, 'Couldn’t save the plan.'), true);
      },
    });
  }

  // ---------- Archive / restore / delete ----------

  readonly confirm = signal<{ plan: Plan; action: 'archive' | 'delete' } | null>(null);
  readonly working = signal(false);

  /** Plans with people on them can only be archived; unused ones can also be deleted. */
  canDelete(plan: Plan): boolean {
    return plan.usage.branches === 0 && plan.usage.tenants === 0;
  }

  askArchive(plan: Plan): void {
    if (plan.isTrialPlan) {
      this.showToast('The free trial runs on this plan. Pick another trial plan first.', true);
      return;
    }
    this.confirm.set({ plan, action: 'archive' });
  }

  askDelete(plan: Plan): void {
    this.confirm.set({ plan, action: 'delete' });
  }

  confirmAction(): void {
    const target = this.confirm();
    if (!target || this.working()) return;
    const { plan, action } = target;
    this.working.set(true);
    const request =
      action === 'archive' ? this.plansApi.archive(plan.id) : this.plansApi.delete(plan.id);
    request.subscribe({
      next: () => {
        this.working.set(false);
        this.confirm.set(null);
        this.closeEditor();
        this.load();
        this.loadHistory();
        this.showToast(action === 'archive' ? `${plan.name} archived` : `${plan.name} deleted`);
      },
      error: (err) => {
        this.working.set(false);
        this.showToast(
          apiErrorMessage(
            err,
            action === 'delete'
              ? 'This plan has been used, so it can’t be deleted. Archive it instead.'
              : 'Couldn’t archive the plan.',
          ),
          true,
        );
      },
    });
  }

  restore(plan: Plan): void {
    if (this.working()) return;
    this.working.set(true);
    this.plansApi.restore(plan.id).subscribe({
      next: (restored) => {
        this.working.set(false);
        this.plans.update((list) => list.map((p) => (p.id === restored.id ? restored : p)));
        this.loadHistory();
        this.showToast(`${restored.name} is available for new subscriptions again`);
      },
      error: (err) => {
        this.working.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t restore the plan.'), true);
      },
    });
  }

  /** Bring the first invalid field into view, since it may be scrolled out of the drawer. */
  private focusFirstError(): void {
    setTimeout(() => {
      const field = this.host.nativeElement.querySelector<HTMLElement>(
        '.editor input.ng-invalid, .editor select.ng-invalid, .editor textarea.ng-invalid',
      );
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field?.focus({ preventScroll: true });
    });
  }

  // ---------- Free trial ----------

  readonly trial = signal<TrialSettings | null>(null);
  readonly trialError = signal('');
  readonly savingTrial = signal(false);

  readonly trialForm = this.fb.group({
    isEnabled: [false],
    trialDays: this.fb.control<number>(14, [
      Validators.required,
      Validators.min(1),
      Validators.max(90),
      Validators.pattern(/^\d+$/),
    ]),
    planId: [''],
  });

  loadTrial(): void {
    this.trialError.set('');
    this.plansApi.trialSettings().subscribe({
      next: (settings) => this.applyTrial(settings),
      error: (err) =>
        this.trialError.set(apiErrorMessage(err, 'Couldn’t load the free-trial settings.')),
    });
  }

  private applyTrial(settings: TrialSettings): void {
    this.trial.set(settings);
    this.trialForm.reset({
      isEnabled: settings.isEnabled,
      trialDays: settings.trialDays,
      planId: settings.planId ?? '',
    });
    if (!this.canManage) this.trialForm.disable();
  }

  saveTrial(): void {
    if (this.trialForm.invalid || this.savingTrial()) {
      this.trialForm.markAllAsTouched();
      return;
    }
    const { isEnabled, trialDays, planId } = this.trialForm.getRawValue();
    if (isEnabled && !planId) {
      this.showToast('Choose which plan the trial runs on.', true);
      return;
    }
    this.savingTrial.set(true);
    this.plansApi
      .updateTrialSettings({ isEnabled, trialDays: Number(trialDays), planId: planId || null })
      .subscribe({
        next: (settings) => {
          this.savingTrial.set(false);
          this.applyTrial(settings);
          // The "Trial plan" badge may have moved to another plan.
          this.load();
          this.loadHistory();
          this.showToast('Free-trial settings saved. They apply to trials started from now on.');
        },
        error: (err) => {
          this.savingTrial.set(false);
          this.showToast(apiErrorMessage(err, 'Couldn’t save the free-trial settings.'), true);
        },
      });
  }

  // ---------- Change history ----------

  readonly history = signal<AuditLogEntry[]>([]);
  readonly historyMeta = signal<PaginationMeta | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  readonly who = auditActor;
  readonly historyTarget = auditTarget;
  readonly historyChange = auditChange;
  readonly tone = auditTone;

  /** First page replaces the list; later pages ("Show more") append. */
  loadHistory(page = 1): void {
    this.historyLoading.set(true);
    this.historyError.set('');
    this.plansApi.history(page, HISTORY_PAGE).subscribe({
      next: ({ data, meta }) => {
        this.history.update((list) => (page === 1 ? data : [...list, ...data]));
        this.historyMeta.set(meta);
        this.historyLoading.set(false);
      },
      error: (err) => {
        this.historyError.set(apiErrorMessage(err, 'Couldn’t load the change history.'));
        this.historyLoading.set(false);
      },
    });
  }

  // ---------- Toast ----------

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  private showToast(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), error ? 5000 : 3000);
  }
}

/** Empty number inputs come back as `null` or `''`; both mean "not set". */
function blankToNull(value: number | string | null): number | null {
  return value === null || value === '' ? null : Number(value);
}
