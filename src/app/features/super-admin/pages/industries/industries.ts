import { Observable } from 'rxjs';
import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { AuthService } from '../../../../core/services/auth.service';
import { PaginationMeta } from '../../../../core/models/api.model';
import { apiErrorMessage, apiFieldErrors } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { AuditLogEntry } from '../../models/audit.model';
import {
  EVALUATION_REASONS,
  FeatureFlag,
  FlagCell,
  FlagEvaluation,
  FlagMatrix,
  FlagMatrixColumn,
  FlagOverride,
  FlagScope,
} from '../../models/feature-flag.model';
import { Industry } from '../../models/industry.model';
import { TenantRow } from '../../models/tenant.model';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { IndustriesService } from '../../services/industries.service';
import { TenantsService } from '../../services/tenants.service';
import { auditActor, auditChange, auditTarget, auditTone } from '../../utils/audit-format';

/** Rollout steps, in percent of eligible tenants. */
const ROLLOUT_STEPS = [10, 20, 50, 100];
const HISTORY_PAGE = 8;

/** Terms a new industry starts with; more can be added. */
const DEFAULT_TERMS = ['customer', 'booking', 'staff'];

type TermGroup = FormGroup<{ key: FormControl<string>; value: FormControl<string> }>;

/** Industry packs (terms and modules) and the feature-flag matrix by plan and industry. */
@Component({
  selector: 'app-super-admin-industries',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './industries.html',
  styleUrl: './industries.css',
})
export class Industries {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly industriesApi = inject(IndustriesService);
  private readonly flagsApi = inject(FeatureFlagsService);
  private readonly tenantsApi = inject(TenantsService);
  private readonly auth = inject(AuthService);

  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;
  readonly reasons = EVALUATION_REASONS;

  /** EDIT creates and edits industries and flags; FULL also archives and restores them. */
  readonly canEdit = this.auth.can('FEATURE_FLAGS', 'EDIT');
  readonly canManage = this.auth.can('FEATURE_FLAGS', 'FULL');

  readonly showArchived = signal(false);

  constructor() {
    this.loadIndustries();
    this.loadMatrix();
    this.loadHistory();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toastTimer);
      clearTimeout(this.searchTimer);
    });
  }

  toggleArchived(): void {
    this.showArchived.update((on) => !on);
    this.loadIndustries();
    this.loadMatrix();
  }

  // ---------- Industries ----------

  readonly industries = signal<Industry[]>([]);
  readonly industriesLoading = signal(true);
  readonly industriesError = signal('');

  loadIndustries(): void {
    this.industriesLoading.set(true);
    this.industriesError.set('');
    this.industriesApi.list(this.showArchived()).subscribe({
      next: (list) => {
        this.industries.set(list);
        this.industriesLoading.set(false);
      },
      error: (err) => {
        this.industriesError.set(apiErrorMessage(err, 'Couldn’t load industries.'));
        this.industriesLoading.set(false);
      },
    });
  }

  /** "Client, appointment, stylist": the terminology values, in order. */
  termsLine(industry: Industry): string {
    const values = Object.values(industry.terminology ?? {});
    return values.length ? values.join(', ') : 'Default terms';
  }

  // ---------- Feature matrix ----------

  readonly matrix = signal<FlagMatrix | null>(null);
  readonly matrixLoading = signal(true);
  readonly matrixError = signal('');
  /** `flagId:scope:targetId` of the cell being saved. */
  readonly savingCell = signal('');

  /** Archived plans and industries only show as columns when archived items are shown. */
  readonly planColumns = computed(() =>
    (this.matrix()?.plans ?? []).filter((c) => c.isActive || this.showArchived()),
  );
  readonly industryColumns = computed(() =>
    (this.matrix()?.industries ?? []).filter((c) => c.isActive || this.showArchived()),
  );
  readonly flags = computed(() => this.matrix()?.flags ?? []);

  /** Flags released to only part of their audience. */
  readonly rollouts = computed(() =>
    this.flags()
      .filter((f) => f.isActive && f.rolloutPercent < 100)
      .map((flag) => ({ flag, next: ROLLOUT_STEPS.find((s) => s > flag.rolloutPercent) ?? 100 })),
  );

  loadMatrix(): void {
    this.matrixLoading.set(true);
    this.matrixError.set('');
    this.flagsApi.matrix(this.showArchived()).subscribe({
      next: (matrix) => {
        this.matrix.set(matrix);
        this.matrixLoading.set(false);
        // Keep an open flag drawer in step with the reloaded data.
        const open = this.selectedFlag();
        if (open) this.selectedFlag.set(matrix.flags.find((f) => f.id === open.id) ?? open);
      },
      error: (err) => {
        this.matrixError.set(apiErrorMessage(err, 'Couldn’t load feature flags.'));
        this.matrixLoading.set(false);
      },
    });
  }

  cell(flag: FeatureFlag, scope: FlagScope, targetId: string): FlagCell {
    const cells = scope === 'PLAN' ? flag.plans : flag.industries;
    return cells?.[targetId] ?? { enabled: flag.defaultEnabled, source: 'DEFAULT' };
  }

  cellKey(flag: FeatureFlag, scope: FlagScope, targetId: string): string {
    return `${flag.id}:${scope}:${targetId}`;
  }

  /** Click a cell to set a rule opposite to what it shows now. */
  toggleCell(flag: FeatureFlag, scope: FlagScope, column: FlagMatrixColumn): void {
    const on = !this.cell(flag, scope, column.id).enabled;
    this.saveRule(flag, scope, column, on);
  }

  /** Clears the rule, so the cell follows the flag's default again. */
  resetCell(flag: FeatureFlag, scope: FlagScope, column: FlagMatrixColumn): void {
    this.saveRule(flag, scope, column, null);
  }

  private saveRule(
    flag: FeatureFlag,
    scope: FlagScope,
    column: FlagMatrixColumn,
    enabled: boolean | null,
  ): void {
    if (!this.canEdit || !flag.isActive || this.savingCell()) return;
    this.savingCell.set(this.cellKey(flag, scope, column.id));
    this.flagsApi.setRule(flag.id, scope, column.id, enabled).subscribe({
      next: (updated) => {
        this.savingCell.set('');
        this.replaceFlag(updated);
        // Industry cards list the flags on for each industry.
        if (scope === 'INDUSTRY') this.loadIndustries();
        this.loadHistory();
        const where = `${column.name} ${scope === 'PLAN' ? 'plan' : 'industry'}`;
        this.showToast(
          enabled === null
            ? `${flag.name} for ${where} now follows the default (${updated.defaultEnabled ? 'on' : 'off'})`
            : `${flag.name} ${enabled ? 'on' : 'off'} for ${where}`,
        );
      },
      error: (err) => {
        this.savingCell.set('');
        this.showToast(apiErrorMessage(err, 'Couldn’t change this cell.'), true);
      },
    });
  }

  /** The cells of a flag that have their own rule (shown in the flag drawer, with Reset). */
  ruleCells(flag: FeatureFlag): { scope: FlagScope; column: FlagMatrixColumn; enabled: boolean }[] {
    const rows: { scope: FlagScope; column: FlagMatrixColumn; enabled: boolean }[] = [];
    for (const column of this.matrix()?.plans ?? []) {
      const c = flag.plans?.[column.id];
      if (c?.source === 'RULE') rows.push({ scope: 'PLAN', column, enabled: c.enabled });
    }
    for (const column of this.matrix()?.industries ?? []) {
      const c = flag.industries?.[column.id];
      if (c?.source === 'RULE') rows.push({ scope: 'INDUSTRY', column, enabled: c.enabled });
    }
    return rows;
  }

  private replaceFlag(updated: FeatureFlag): void {
    this.matrix.update((m) =>
      m ? { ...m, flags: m.flags.map((f) => (f.id === updated.id ? updated : f)) } : m,
    );
    if (this.selectedFlag()?.id === updated.id) this.selectedFlag.set(updated);
  }

  // ---------- Rollouts ----------

  readonly savingRollout = signal('');

  stepUp(flag: FeatureFlag): void {
    const next = ROLLOUT_STEPS.find((s) => s > flag.rolloutPercent) ?? 100;
    this.saveRollout(flag, next);
  }

  saveRollout(flag: FeatureFlag, percent: number): void {
    const value = Math.round(Number(percent));
    if (
      !this.canEdit ||
      this.savingRollout() ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 100
    )
      return;
    if (value === flag.rolloutPercent) return;
    this.savingRollout.set(flag.id);
    this.flagsApi.setRollout(flag.id, value).subscribe({
      next: (updated) => {
        this.savingRollout.set('');
        this.replaceFlag(updated);
        this.loadHistory();
        this.showToast(
          value >= 100
            ? `${flag.name} is now on for everyone eligible`
            : `${flag.name}: ${value}% of eligible tenants`,
        );
      },
      error: (err) => {
        this.savingRollout.set('');
        this.showToast(apiErrorMessage(err, 'Couldn’t change the rollout.'), true);
      },
    });
  }

  // ---------- Flag drawer (view / edit / new) ----------

  /** The flag open in the drawer; 'new' while creating one. */
  readonly selectedFlag = signal<FeatureFlag | null>(null);
  readonly creatingFlag = signal(false);
  readonly flagSubmitted = signal(false);
  readonly flagSaving = signal(false);
  readonly flagErrors = signal<Record<string, string>>({});

  readonly flagForm = this.fb.group({
    key: [
      '',
      [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(60),
        Validators.pattern(/^[A-Za-z0-9_]+$/),
      ],
    ],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    description: ['', Validators.maxLength(500)],
    defaultEnabled: [false],
    rolloutPercent: this.fb.control<number>(100, [
      Validators.required,
      Validators.min(0),
      Validators.max(100),
    ]),
  });

  openNewFlag(): void {
    this.closeAll();
    this.creatingFlag.set(true);
    this.resetFlagForm();
    this.flagForm.controls.key.enable();
    this.flagForm.controls.rolloutPercent.enable();
  }

  openFlag(flag: FeatureFlag): void {
    this.closeAll();
    this.selectedFlag.set(flag);
    this.resetFlagForm();
    this.flagForm.reset({
      key: flag.key,
      name: flag.name,
      description: flag.description ?? '',
      defaultEnabled: flag.defaultEnabled,
      rolloutPercent: flag.rolloutPercent,
    });
    this.flagForm.controls.key.disable();
    // The rollout has its own control in the drawer.
    this.flagForm.controls.rolloutPercent.disable();
    if (!this.canEdit || !flag.isActive) this.flagForm.disable();
    this.loadOverrides(flag);
  }

  private resetFlagForm(): void {
    this.flagSubmitted.set(false);
    this.flagSaving.set(false);
    this.flagErrors.set({});
    this.flagForm.enable();
    this.flagForm.reset();
  }

  saveFlag(): void {
    this.flagSubmitted.set(true);
    this.flagErrors.set({});
    if (this.flagForm.invalid || this.flagSaving()) {
      this.flagForm.markAllAsTouched();
      return;
    }
    const v = this.flagForm.getRawValue();
    const existing = this.selectedFlag();
    const request = existing
      ? this.flagsApi.update(existing.id, {
          name: v.name.trim(),
          description: v.description.trim() || null,
          defaultEnabled: v.defaultEnabled,
        })
      : this.flagsApi.create({
          key: v.key.trim().toUpperCase(),
          name: v.name.trim(),
          description: v.description.trim() || null,
          defaultEnabled: v.defaultEnabled,
          rolloutPercent: Math.round(Number(v.rolloutPercent)),
        });

    this.flagSaving.set(true);
    request.subscribe({
      next: (saved) => {
        this.flagSaving.set(false);
        this.loadHistory();
        if (existing) {
          this.replaceFlag(saved);
          this.flagForm.markAsPristine();
          this.showToast(`${saved.name} saved`);
        } else {
          this.closeAll();
          // A new flag gets cells for every plan and industry: reload the matrix.
          this.loadMatrix();
          this.showToast(
            `${saved.name} created. Switch it on for plans and industries in the matrix.`,
          );
        }
      },
      error: (err) => {
        this.flagSaving.set(false);
        this.flagErrors.set(apiFieldErrors(err));
        this.showToast(apiErrorMessage(err, 'Couldn’t save the flag.'), true);
      },
    });
  }

  flagInvalid(name: keyof typeof this.flagForm.controls): boolean {
    const control = this.flagForm.controls[name];
    return control.invalid && (control.touched || this.flagSubmitted());
  }

  // ---------- Overrides ----------

  readonly overrides = signal<FlagOverride[]>([]);
  readonly overridesLoading = signal(false);
  readonly overridesError = signal('');
  readonly overrideBusy = signal(false);

  readonly tenantSearch = signal('');
  readonly tenantResults = signal<TenantRow[]>([]);
  readonly tenantSearchError = signal('');
  readonly overrideTenant = signal<TenantRow | null>(null);
  readonly overrideEnabled = signal(true);
  readonly overrideReason = signal('');
  private searchTimer?: ReturnType<typeof setTimeout>;

  private loadOverrides(flag: FeatureFlag): void {
    this.overrides.set([]);
    this.overridesError.set('');
    this.overridesLoading.set(true);
    this.clearOverrideForm();
    this.flagsApi.overrides(flag.id).subscribe({
      next: (list) => {
        this.overrides.set(list);
        this.overridesLoading.set(false);
      },
      error: (err) => {
        this.overridesError.set(apiErrorMessage(err, 'Couldn’t load the overrides.'));
        this.overridesLoading.set(false);
      },
    });
  }

  onTenantSearch(value: string): void {
    this.tenantSearch.set(value);
    this.overrideTenant.set(null);
    clearTimeout(this.searchTimer);
    const term = value.trim();
    if (term.length < 2) {
      this.tenantResults.set([]);
      return;
    }
    this.searchTimer = setTimeout(() => {
      this.tenantSearchError.set('');
      this.tenantsApi.list({ search: term, limit: 6 }).subscribe({
        next: ({ data }) => this.tenantResults.set(data),
        error: (err) =>
          this.tenantSearchError.set(apiErrorMessage(err, 'Couldn’t search tenants.')),
      });
    }, 300);
  }

  pickTenant(tenant: TenantRow): void {
    this.overrideTenant.set(tenant);
    this.tenantSearch.set(tenant.businessName || tenant.name);
    this.tenantResults.set([]);
  }

  tenantLabel(tenant: { name: string; businessName: string | null }): string {
    return tenant.businessName ? `${tenant.businessName} (${tenant.name})` : tenant.name;
  }

  saveOverride(): void {
    const flag = this.selectedFlag();
    const tenant = this.overrideTenant();
    if (!flag || !tenant || this.overrideBusy()) return;
    this.overrideBusy.set(true);
    this.flagsApi
      .setOverride(flag.id, tenant.id, this.overrideEnabled(), this.overrideReason().trim() || null)
      .subscribe({
        next: (saved) => {
          this.overrideBusy.set(false);
          this.overrides.update((list) => [
            saved,
            ...list.filter((o) => o.tenant.id !== saved.tenant.id),
          ]);
          this.clearOverrideForm();
          this.loadMatrix();
          this.loadHistory();
          this.showToast(
            `${flag.name} forced ${saved.enabled ? 'on' : 'off'} for ${this.tenantLabel(saved.tenant)}`,
          );
        },
        error: (err) => {
          this.overrideBusy.set(false);
          this.showToast(apiErrorMessage(err, 'Couldn’t save the override.'), true);
        },
      });
  }

  removeOverride(override: FlagOverride): void {
    const flag = this.selectedFlag();
    if (!flag || this.overrideBusy()) return;
    this.overrideBusy.set(true);
    this.flagsApi.removeOverride(flag.id, override.tenant.id).subscribe({
      next: () => {
        this.overrideBusy.set(false);
        this.overrides.update((list) => list.filter((o) => o.id !== override.id));
        this.loadMatrix();
        this.loadHistory();
        this.showToast(
          `Override removed. ${this.tenantLabel(override.tenant)} follows the normal rules again.`,
        );
      },
      error: (err) => {
        this.overrideBusy.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t remove the override.'), true);
      },
    });
  }

  private clearOverrideForm(): void {
    clearTimeout(this.searchTimer);
    this.tenantSearch.set('');
    this.tenantResults.set([]);
    this.tenantSearchError.set('');
    this.overrideTenant.set(null);
    this.overrideEnabled.set(true);
    this.overrideReason.set('');
  }

  // ---------- Industry drawer ----------

  /** The industry open in the drawer; null with `creatingIndustry` while creating one. */
  readonly selectedIndustry = signal<Industry | null>(null);
  readonly creatingIndustry = signal(false);
  readonly industrySubmitted = signal(false);
  readonly industrySaving = signal(false);
  readonly industryErrors = signal<Record<string, string>>({});

  readonly industryForm = this.fb.group({
    code: [
      '',
      [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(40),
        Validators.pattern(/^[A-Za-z0-9_ -]+$/),
      ],
    ],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    description: ['', Validators.maxLength(500)],
    sortOrder: this.fb.control<number>(0, [Validators.min(0), Validators.max(10000)]),
    terms: this.fb.array<TermGroup>([]),
  });

  get terms(): FormArray<TermGroup> {
    return this.industryForm.controls.terms;
  }

  openNewIndustry(): void {
    this.closeAll();
    this.creatingIndustry.set(true);
    this.resetIndustryForm();
    this.industryForm.reset({ sortOrder: (this.industries().at(-1)?.sortOrder ?? 0) + 1 });
    DEFAULT_TERMS.forEach((key) => this.addTerm(key));
  }

  openIndustry(industry: Industry): void {
    this.closeAll();
    this.selectedIndustry.set(industry);
    this.resetIndustryForm();
    this.industryForm.reset({
      code: industry.code,
      name: industry.name,
      description: industry.description ?? '',
      sortOrder: industry.sortOrder,
    });
    Object.entries(industry.terminology ?? {}).forEach(([key, value]) => this.addTerm(key, value));
    this.industryForm.controls.code.disable();
    if (!this.canEdit) this.industryForm.disable();
  }

  private resetIndustryForm(): void {
    this.industrySubmitted.set(false);
    this.industrySaving.set(false);
    this.industryErrors.set({});
    this.terms.clear();
    this.industryForm.enable();
  }

  addTerm(key = '', value = ''): void {
    this.terms.push(
      this.fb.group({
        key: [key, [Validators.maxLength(40), Validators.pattern(/^[a-zA-Z][a-zA-Z0-9_]*$/)]],
        value: [value, Validators.maxLength(60)],
      }),
    );
  }

  removeTerm(index: number): void {
    this.terms.removeAt(index);
  }

  /**
   * A word with no term name can't be saved. A term name with no word is just skipped,
   * so the suggested rows on a new industry can be left blank.
   */
  termsIncomplete(): boolean {
    return this.terms.controls.some((g) => {
      const { key, value } = g.getRawValue();
      return !key.trim() && !!value.trim();
    });
  }

  saveIndustry(): void {
    this.industrySubmitted.set(true);
    this.industryErrors.set({});
    if (this.industryForm.invalid || this.termsIncomplete() || this.industrySaving()) {
      this.industryForm.markAllAsTouched();
      return;
    }
    const v = this.industryForm.getRawValue();
    const terminology = Object.fromEntries(
      v.terms
        .map((t) => [t.key.trim(), t.value.trim()] as const)
        .filter(([key, value]) => key && value),
    );
    const existing = this.selectedIndustry();
    const fields = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      terminology,
      sortOrder: Number(v.sortOrder) || 0,
    };
    const request = existing
      ? this.industriesApi.update(existing.id, fields)
      : this.industriesApi.create({ code: v.code.trim(), ...fields });

    this.industrySaving.set(true);
    request.subscribe({
      next: (saved) => {
        this.industrySaving.set(false);
        this.closeAll();
        this.loadIndustries();
        this.loadHistory();
        // A new industry is a new matrix column.
        if (!existing) this.loadMatrix();
        this.showToast(
          existing
            ? `${saved.name} saved`
            : `${saved.name} created. Its features start from each flag's default.`,
        );
      },
      error: (err) => {
        this.industrySaving.set(false);
        this.industryErrors.set(apiFieldErrors(err));
        this.showToast(apiErrorMessage(err, 'Couldn’t save the industry.'), true);
      },
    });
  }

  industryInvalid(name: 'code' | 'name' | 'description'): boolean {
    const control = this.industryForm.controls[name];
    return control.invalid && (control.touched || this.industrySubmitted());
  }

  // ---------- Archive / restore (industries and flags) ----------

  readonly confirm = signal<{
    kind: 'industry' | 'flag';
    id: string;
    name: string;
    detail: string;
  } | null>(null);
  readonly working = signal(false);

  askArchiveIndustry(industry: Industry): void {
    this.confirm.set({
      kind: 'industry',
      id: industry.id,
      name: industry.name,
      detail: `New tenants won't be able to choose it.${industry.tenantCount ? ` The ${industry.tenantCount} tenants already in it keep it.` : ''} You can restore it later.`,
    });
  }

  askArchiveFlag(flag: FeatureFlag): void {
    this.confirm.set({
      kind: 'flag',
      id: flag.id,
      name: flag.name,
      detail:
        'It turns off for every tenant straight away. Its rules and overrides are kept, so restoring it brings them back.',
    });
  }

  confirmArchive(): void {
    const target = this.confirm();
    if (!target || this.working()) return;
    this.working.set(true);
    const request: Observable<unknown> =
      target.kind === 'industry'
        ? this.industriesApi.archive(target.id)
        : this.flagsApi.archive(target.id);
    request.subscribe({
      next: () => {
        this.working.set(false);
        this.confirm.set(null);
        this.closeAll();
        this.reloadAll();
        this.showToast(`${target.name} archived`);
      },
      error: (err) => {
        this.working.set(false);
        this.showToast(apiErrorMessage(err, `Couldn’t archive ${target.name}.`), true);
      },
    });
  }

  restore(kind: 'industry' | 'flag', id: string, name: string): void {
    if (this.working()) return;
    this.working.set(true);
    const request: Observable<unknown> =
      kind === 'industry' ? this.industriesApi.restore(id) : this.flagsApi.restore(id);
    request.subscribe({
      next: () => {
        this.working.set(false);
        this.closeAll();
        this.reloadAll();
        this.showToast(`${name} restored`);
      },
      error: (err) => {
        this.working.set(false);
        this.showToast(apiErrorMessage(err, `Couldn’t restore ${name}.`), true);
      },
    });
  }

  private reloadAll(): void {
    this.loadIndustries();
    this.loadMatrix();
    this.loadHistory();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm()) this.confirm.set(null);
    else this.closeAll();
  }

  closeAll(): void {
    this.selectedFlag.set(null);
    this.creatingFlag.set(false);
    this.selectedIndustry.set(null);
    this.creatingIndustry.set(false);
    this.clearOverrideForm();
  }

  // ---------- Check a branch ----------

  readonly branchId = signal('');
  readonly evaluation = signal<FlagEvaluation | null>(null);
  readonly evaluating = signal(false);
  readonly evaluationError = signal('');

  evaluate(): void {
    const id = this.branchId().trim();
    if (!id || this.evaluating()) return;
    this.evaluating.set(true);
    this.evaluationError.set('');
    this.flagsApi.evaluate(id).subscribe({
      next: (result) => {
        this.evaluation.set(result);
        this.evaluating.set(false);
      },
      error: (err) => {
        this.evaluation.set(null);
        this.evaluationError.set(
          apiErrorMessage(err, 'Couldn’t check this branch. Check the branch ID.'),
        );
        this.evaluating.set(false);
      },
    });
  }

  // ---------- History ----------

  readonly history = signal<AuditLogEntry[]>([]);
  readonly historyMeta = signal<PaginationMeta | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  readonly who = auditActor;
  readonly historyTarget = auditTarget;
  readonly historyChange = auditChange;
  readonly tone = auditTone;

  loadHistory(page = 1): void {
    this.historyLoading.set(true);
    this.historyError.set('');
    this.flagsApi.history(page, HISTORY_PAGE).subscribe({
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
