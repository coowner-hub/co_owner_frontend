import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatMoney } from '../../../../../shared/utils/money';
import { counts, num } from '../../../../../shared/utils/read';
import {
  APPROVAL_MODE_LABELS,
  ApprovalMode,
  MarketingStatus,
  HEALTH_SORTS,
  MessagingPeriod,
  QUALITIES,
  QUALITY_LABELS,
  QUALITY_TONES,
  Quality,
  TenantHealthDetail,
  TenantHealthQuery,
  TenantHealthRow,
  TenantHealthUpdate,
} from '../../../models/campaign.model';
import { CampaignsService } from '../../../services/campaigns.service';
import { MessagingFilters } from '../messaging-filters';
import { PeriodPicker } from '../period-picker/period-picker';

const PAGE_SIZE = 20;
/** Daily limit choices; the tenant's own value is added when it isn't one of these. */
const DAILY_LIMITS = [50, 100, 200, 500, 1000, 2000, 5000];

type PanelForm = 'pause' | 'message' | null;

/** "Tenant health": delivery numbers by tenant, with marketing controls for the selected one. */
@Component({
  selector: 'app-tenant-health',
  standalone: true,
  imports: [DecimalPipe, ReactiveFormsModule, RouterLink, PeriodPicker],
  templateUrl: './tenant-health.html',
  styleUrl: '../messaging-tabs.css',
})
export class TenantHealth {
  private readonly api = inject(CampaignsService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);

  readonly period = input<MessagingPeriod>({ range: 'today' });
  readonly industry = input('');
  readonly notify = output<{ message: string; error?: boolean }>();

  readonly canManage = this.auth.can('MESSAGING', 'FULL');
  readonly canMessage = this.auth.can('MESSAGING', 'EDIT');
  readonly qualities = QUALITIES;
  readonly qualityLabels = QUALITY_LABELS;
  readonly qualityTones = QUALITY_TONES;
  readonly approvalModes = Object.entries(APPROVAL_MODE_LABELS) as [ApprovalMode, string][];
  readonly approvalModeLabels = APPROVAL_MODE_LABELS;
  readonly formatMoney = formatMoney;

  readonly rows = signal<TenantHealthRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly byQuality = signal<Record<string, number>>({});
  readonly pausedCount = signal<number | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');

  readonly search = signal('');
  readonly quality = signal<Quality | ''>('');
  readonly marketing = signal<MarketingStatus | ''>('');
  readonly sort = signal('');
  readonly sorts = HEALTH_SORTS;
  /** Period and business type live on the page, shared with the header cards. */
  readonly filters = inject(MessagingFilters);
  readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  // ---------- Side panel ----------
  readonly selectedId = signal<string | null>(null);
  readonly detail = signal<TenantHealthDetail | null>(null);
  readonly detailError = signal('');
  readonly saving = signal(false);
  readonly panelForm = signal<PanelForm>(null);
  readonly formError = signal('');

  readonly pauseForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
  });
  readonly messageForm = this.fb.group({
    subject: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(150)]],
    message: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(2000)]],
  });

  readonly selectedRow = computed(
    () => this.rows().find((r) => r.tenantId === this.selectedId()) ?? null,
  );

  readonly dailyLimits = computed(() => {
    const current = this.detail()?.dailyLimit;
    return current != null && !DAILY_LIMITS.includes(current)
      ? [...DAILY_LIMITS, current].sort((a, b) => a - b)
      : DAILY_LIMITS;
  });

  constructor() {
    effect(() => {
      this.period();
      this.industry();
      untracked(() => {
        this.page.set(1);
        this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  private query(): TenantHealthQuery {
    return {
      ...this.period(),
      industry: this.industry(),
      search: this.search().trim(),
      quality: this.quality(),
      marketing: this.marketing(),
      sort: this.sort(),
    };
  }

  hasFilters(): boolean {
    return !!(
      this.search().trim() ||
      this.quality() ||
      this.marketing() ||
      this.sort() ||
      this.industry()
    );
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.tenantHealth({ ...this.query(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta, extra }) => {
        this.rows.set(data);
        this.meta.set(meta);
        this.byQuality.set(counts(extra, 'byQuality'));
        this.pausedCount.set(num(extra, 'paused', 'paused.count'));
        this.loading.set(false);
        // Keep the selection if the tenant is still listed, else show the first (worst) one.
        const keep = data.some((r) => r.tenantId === this.selectedId());
        if (!keep) this.select(data[0]?.tenantId ?? null);
        else this.loadDetail();
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load tenant health.'));
        this.loading.set(false);
      },
    });
  }

  setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  }

  setQuality(value: string): void {
    this.quality.set(value as Quality | '');
    this.reload();
  }

  setMarketing(value: string): void {
    this.marketing.set(value as MarketingStatus | '');
    this.reload();
  }

  setSort(value: string): void {
    this.sort.set(value);
    this.reload();
  }

  /** Business type is shared with the header cards; changing it reloads both. */
  setIndustry(value: string): void {
    this.filters.setIndustry(value);
  }

  clearFilters(): void {
    const hadIndustry = !!this.industry();
    this.search.set('');
    this.quality.set('');
    this.marketing.set('');
    this.sort.set('');
    // Clearing the business type reloads the list through the `industry` input.
    if (hadIndustry) this.filters.setIndustry('');
    else this.reload();
  }

  private reload(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  qualityOption(q: Quality): string {
    const n = this.byQuality()[q];
    return `Quality: ${QUALITY_LABELS[q]}${n !== undefined ? ` (${n})` : ''}`;
  }

  // ---------- Side panel ----------

  select(tenantId: string | null): void {
    if (tenantId === this.selectedId() && this.detail()) return;
    this.selectedId.set(tenantId);
    this.detail.set(null);
    this.closeForm();
    if (tenantId) this.loadDetail();
  }

  loadDetail(): void {
    const id = this.selectedId();
    if (!id) return;
    this.detailError.set('');
    this.api.tenantHealthDetail(id, this.period()).subscribe({
      next: (d) => {
        if (this.selectedId() === id) this.detail.set(d);
      },
      error: (err) => {
        if (this.selectedId() === id) {
          this.detailError.set(apiErrorMessage(err, 'Couldn’t load this tenant.'));
        }
      },
    });
  }

  openForm(form: PanelForm): void {
    this.formError.set('');
    this.pauseForm.reset();
    this.messageForm.reset();
    this.panelForm.set(form);
  }

  closeForm(): void {
    this.panelForm.set(null);
    this.formError.set('');
  }

  resume(): void {
    this.update({ marketingStatus: 'ACTIVE' }, 'Marketing resumed.');
  }

  pause(): void {
    if (this.pauseForm.invalid) {
      this.pauseForm.markAllAsTouched();
      return;
    }
    const reason = this.pauseForm.getRawValue().reason.trim();
    this.update({ marketingStatus: 'PAUSED', reason }, 'Marketing paused.');
  }

  setDailyLimit(value: string): void {
    const dailyLimit = value === '' ? null : Number(value);
    this.update(
      { dailyLimit },
      dailyLimit === null ? 'Daily limit back to the platform default.' : 'Daily limit updated.',
    );
  }

  setApprovalMode(value: string): void {
    this.update({ approvalMode: value as ApprovalMode }, 'Approval mode updated.');
  }

  private update(body: TenantHealthUpdate, done: string): void {
    const id = this.selectedId();
    if (!id) return;
    this.saving.set(true);
    this.formError.set('');
    this.api.updateTenantHealth(id, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.closeForm();
        this.notify.emit({ message: done });
        // The row (marketing, limit) and the panel both change; reload them.
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        const message = apiErrorMessage(err, 'Couldn’t save the change.');
        if (this.panelForm()) this.formError.set(message);
        else this.notify.emit({ message, error: true });
        // Selects show the new value already; put the saved one back.
        this.loadDetail();
      },
    });
  }

  sendMessage(): void {
    const id = this.selectedId();
    if (!id) return;
    if (this.messageForm.invalid) {
      this.messageForm.markAllAsTouched();
      return;
    }
    const { subject, message } = this.messageForm.getRawValue();
    this.saving.set(true);
    this.formError.set('');
    this.api.messageOwner(id, { subject: subject.trim(), message: message.trim() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.closeForm();
        this.notify.emit({ message: 'E-mail sent to the owner.' });
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(apiErrorMessage(err, 'Couldn’t send the e-mail.'));
      },
    });
  }

  exportCsv(): Observable<Blob> {
    return this.api.exportTenantHealth(this.query());
  }
}
