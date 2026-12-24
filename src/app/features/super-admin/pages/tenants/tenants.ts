import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, concatMap, expand, from, map, reduce, toArray } from 'rxjs';

import { PaginationMeta } from '../../../../core/models/api.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDate, timeAgo } from '../../../../shared/utils/date-format';
import { saveFile } from '../../../../shared/utils/download';
import { formatMoney } from '../../../../shared/utils/money';
import { Industry } from '../../models/industry.model';
import { Plan } from '../../models/plan.model';
import {
  SUBSCRIPTION_STATE_LABELS,
  SubscriptionState,
  TenantListQuery,
  TenantRow,
  TenantSummary,
} from '../../models/tenant.model';
import { IndustriesService } from '../../services/industries.service';
import { PlansService } from '../../services/plans.service';
import { TenantsService } from '../../services/tenants.service';
import { BulkAction, BulkResult, TenantBulk, applicable } from './tenant-bulk/tenant-bulk';
import { CreatedTenant, TenantCreate } from './tenant-create/tenant-create';
import { Notice, TenantDetail } from './tenant-detail/tenant-detail';

const PAGE_SIZE = 20;
/** The API has no city list, so the City filter is built from the tenants themselves. */
const CITY_PAGE_SIZE = 100;
const CITY_MAX_PAGES = 10;

/** Distinct city names, case-insensitively, sorted A–Z. */
export function distinctCities(rows: { city?: string | null }[]): string[] {
  const byKey = new Map<string, string>();
  for (const row of rows) {
    const city = row.city?.trim();
    if (city && !byKey.has(city.toLowerCase())) byKey.set(city.toLowerCase(), city);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

type Tab = 'all' | 'active' | 'suspended' | SubscriptionState;
type Sort = 'newest' | 'oldest' | 'name' | 'business' | 'active';

const TAB_QUERY: Record<Tab, Pick<TenantListQuery, 'status' | 'subscription'>> = {
  all: {},
  active: { status: 'ACTIVE' },
  suspended: { status: 'SUSPENDED' },
  PAID: { subscription: 'PAID' },
  TRIAL: { subscription: 'TRIAL' },
  PENDING_PAYMENT: { subscription: 'PENDING_PAYMENT' },
  PAST_DUE: { subscription: 'PAST_DUE' },
  EXPIRED: { subscription: 'EXPIRED' },
};

const SORTS: Record<Sort, { label: string } & Pick<TenantListQuery, 'sortBy' | 'sortOrder'>> = {
  newest: { label: 'Newest first', sortBy: 'createdAt', sortOrder: 'DESC' },
  oldest: { label: 'Oldest first', sortBy: 'createdAt', sortOrder: 'ASC' },
  name: { label: 'Owner name A–Z', sortBy: 'name', sortOrder: 'ASC' },
  business: { label: 'Business name A–Z', sortBy: 'businessName', sortOrder: 'ASC' },
  active: { label: 'Recently active', sortBy: 'lastActiveAt', sortOrder: 'DESC' },
};

/** Every tenant business: search, filters, export, and a detail drawer for one tenant. */
@Component({
  selector: 'app-super-admin-tenants',
  standalone: true,
  imports: [TenantCreate, TenantDetail, TenantBulk],
  templateUrl: './tenants.html',
  styleUrl: './tenants.css',
})
export class Tenants {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tenantsApi = inject(TenantsService);
  private readonly plansApi = inject(PlansService);
  private readonly industriesApi = inject(IndustriesService);
  private readonly auth = inject(AuthService);

  readonly timeAgo = timeAgo;
  readonly formatDate = formatDate;
  readonly formatMoney = formatMoney;
  readonly stateLabels = SUBSCRIPTION_STATE_LABELS;
  readonly sorts = Object.entries(SORTS).map(([key, value]) => ({
    key: key as Sort,
    label: value.label,
  }));

  readonly canCreate = this.auth.can('TENANTS', 'EDIT');
  /** Suspend, reactivate and delete need full access; nudges need edit. */
  readonly canManage = this.auth.can('TENANTS', 'FULL');

  // ---------- Lookups ----------

  readonly plans = signal<Plan[]>([]);
  readonly industries = signal<Industry[]>([]);

  // ---------- List ----------

  readonly tenants = signal<TenantRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly summary = signal<TenantSummary | null>(null);

  readonly tab = signal<Tab>('all');
  readonly search = signal(this.route.snapshot.queryParamMap.get('search') ?? '');
  readonly industry = signal('');
  readonly planCode = signal('');
  readonly city = signal('');
  /** Options for the City filter. */
  readonly cities = signal<string[]>([]);
  readonly sort = signal<Sort>('newest');
  readonly page = signal(1);
  readonly exporting = signal(false);
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly hasFilters = computed(
    () =>
      this.tab() !== 'all' ||
      !!this.search().trim() ||
      !!this.industry() ||
      !!this.planCode() ||
      !!this.city(),
  );

  readonly tabs = computed(() => {
    const s = this.summary();
    const tabs: { key: Tab; label: string; count: number | null; alert?: boolean }[] = [
      { key: 'all', label: 'All', count: s?.total ?? null },
      { key: 'active', label: 'Active', count: s?.active ?? null },
      { key: 'suspended', label: 'Suspended', count: s?.suspended ?? null },
      { key: 'PAID', label: 'Paid', count: s?.paid ?? null },
      { key: 'TRIAL', label: 'Trial', count: s?.trial ?? null },
      {
        key: 'PENDING_PAYMENT',
        label: 'Payment pending',
        count: s?.pendingPayment ?? null,
        alert: true,
      },
      { key: 'PAST_DUE', label: 'Past due', count: s?.pastDue ?? null, alert: true },
      { key: 'EXPIRED', label: 'Expired', count: s?.expired ?? null },
    ];
    return tabs;
  });

  // ---------- Panels ----------

  /** Opened from other pages with `?tenant=<id>`. */
  readonly detailId = signal<string | null>(this.route.snapshot.queryParamMap.get('tenant'));
  readonly detailRow = computed(() => this.tenants().find((t) => t.id === this.detailId()) ?? null);
  /** `?new=1` (the dashboard's Add tenant) opens the create drawer. */
  readonly createOpen = signal(this.canCreate && this.route.snapshot.queryParamMap.has('new'));

  constructor() {
    this.load();
    this.loadSummary();
    this.loadCities();
    this.plansApi.list(true).subscribe({
      next: (plans) => this.plans.set(plans),
      error: () => this.plans.set([]),
    });
    this.industriesApi.list(true).subscribe({
      next: (industries) => this.industries.set(industries),
      error: () => this.industries.set([]),
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
  }

  private filters(): Omit<TenantListQuery, 'page' | 'limit' | 'sortBy' | 'sortOrder'> {
    return {
      ...TAB_QUERY[this.tab()],
      search: this.search().trim(),
      industry: this.industry(),
      planCode: this.planCode(),
      city: this.city(),
    };
  }

  /**
   * Every tenant's city, for the City filter: pages through the list 100 at a time
   * (up to 1,000 tenants) and keeps the distinct names.
   */
  loadCities(): void {
    const fetch = (page: number) =>
      this.tenantsApi.list({
        page,
        limit: CITY_PAGE_SIZE,
        sortBy: 'createdAt',
        sortOrder: 'DESC',
      });
    fetch(1)
      .pipe(
        expand(({ meta }) =>
          meta?.hasNextPage && meta.page < CITY_MAX_PAGES ? fetch(meta.page + 1) : EMPTY,
        ),
        reduce((rows, { data }) => rows.concat(data), [] as TenantRow[]),
      )
      .subscribe({
        next: (rows) => this.cities.set(distinctCities(rows)),
        error: () => this.cities.set([]),
      });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    const { sortBy, sortOrder } = SORTS[this.sort()];
    this.tenantsApi
      .list({ ...this.filters(), sortBy, sortOrder, page: this.page(), limit: PAGE_SIZE })
      .subscribe({
        next: ({ data, meta }) => {
          this.tenants.set(data);
          this.meta.set(meta);
          this.loading.set(false);
        },
        error: (err) => {
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load tenants.'));
          this.loading.set(false);
        },
      });
  }

  loadSummary(): void {
    this.tenantsApi.summary().subscribe({
      next: (summary) => this.summary.set(summary),
      error: () => this.summary.set(null),
    });
  }

  setTab(tab: Tab): void {
    this.tab.set(tab);
    this.applyFilters();
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 300);
  }

  setCity(value: string): void {
    this.city.set(value);
    this.applyFilters();
  }

  setIndustry(value: string): void {
    this.industry.set(value);
    this.applyFilters();
  }

  setPlan(value: string): void {
    this.planCode.set(value);
    this.applyFilters();
  }

  setSort(value: string): void {
    this.sort.set(value as Sort);
    this.applyFilters();
  }

  clearFilters(): void {
    this.tab.set('all');
    this.search.set('');
    this.industry.set('');
    this.planCode.set('');
    this.city.set('');
    this.applyFilters();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  private applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    this.load();
  }

  /** CSV of every tenant matching the current filters (the API caps it at 10,000). */
  exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.tenantsApi.export(this.filters()).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveFile(blob, `koowner-tenants-${new Date().toISOString().slice(0, 10)}.csv`);
        this.showToast('Tenants exported to CSV');
      },
      error: (err) => {
        this.exporting.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t export tenants.'), true);
      },
    });
  }

  // ---------- Row display ----------

  displayName(tenant: TenantRow): string {
    return tenant.businessName || tenant.name;
  }

  industryName(tenant: TenantRow): string {
    return (
      tenant.industry?.name ??
      this.industries().find((i) => i.code === tenant.businessType)?.name ??
      tenant.businessType ??
      '—'
    );
  }

  planNames(tenant: TenantRow): string {
    return tenant.plans.map((p) => p.name).join(', ') || '—';
  }

  stateBadge(state: SubscriptionState): string {
    return {
      PAID: 'badge-success',
      TRIAL: 'badge-info',
      PENDING_PAYMENT: 'badge-warning',
      PAST_DUE: 'badge-danger',
      EXPIRED: 'badge-neutral',
    }[state];
  }

  /** The extra line under the subscription badge. */
  stateNote(tenant: TenantRow): string {
    const notes: string[] = [];
    if (tenant.subscriptionState === 'TRIAL' && tenant.trialEndsAt) {
      notes.push(`Ends ${formatDate(tenant.trialEndsAt)}`);
    }
    if (tenant.pastDueBranches > 0) {
      notes.push(
        `${tenant.pastDueBranches} branch${tenant.pastDueBranches === 1 ? '' : 'es'} past due`,
      );
    }
    if (tenant.pendingPayments > 0) {
      notes.push(
        `${tenant.pendingPayments} payment${tenant.pendingPayments === 1 ? '' : 's'} to verify`,
      );
    }
    return notes.join(' · ');
  }

  // ---------- Panels ----------

  openDetail(tenant: TenantRow | string): void {
    this.createOpen.set(false);
    this.detailId.set(typeof tenant === 'string' ? tenant : tenant.id);
  }

  closeDetail(): void {
    this.detailId.set(null);
    this.clearQuery();
  }

  /** Drop `?tenant=` / `?new=` once their panel closes, so a reload doesn't reopen it. */
  private clearQuery(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.has('tenant') || params.has('new')) {
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  openCreate(): void {
    this.detailId.set(null);
    this.createOpen.set(true);
  }

  closeCreate(): void {
    this.createOpen.set(false);
    this.clearQuery();
  }

  onCreated(created: CreatedTenant): void {
    this.showToast(`${created.name} created`);
    this.reloadAll();
  }

  openCreated(id: string): void {
    this.createOpen.set(false);
    this.openDetail(id);
  }

  onNotice(notice: Notice): void {
    this.showToast(notice.message, notice.error);
  }

  reloadAll(): void {
    this.load();
    this.loadSummary();
    // A new tenant or an edited profile can add a city.
    this.loadCities();
  }

  @HostListener('document:keydown.escape')
  closePanels(): void {
    if (this.bulkAction()) return;
    if (this.createOpen()) this.closeCreate();
    if (this.detailId()) this.closeDetail();
  }

  // ---------- Selection & bulk actions ----------

  /** Selected tenants by id; kept across pages and filters until cleared. */
  readonly selected = signal<Map<string, TenantRow>>(new Map());
  readonly selectedRows = computed(() => [...this.selected().values()]);
  readonly selectedCount = computed(() => this.selected().size);
  readonly allOnPage = computed(() => {
    const rows = this.tenants();
    return rows.length > 0 && rows.every((r) => this.selected().has(r.id));
  });
  readonly someOnPage = computed(
    () => !this.allOnPage() && this.tenants().some((r) => this.selected().has(r.id)),
  );
  readonly bulkAction = signal<BulkAction | null>(null);
  readonly exportingSelected = signal(false);

  isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  toggle(row: TenantRow): void {
    const next = new Map(this.selected());
    if (next.has(row.id)) next.delete(row.id);
    else next.set(row.id, row);
    this.selected.set(next);
  }

  togglePage(): void {
    const next = new Map(this.selected());
    if (this.allOnPage()) this.tenants().forEach((r) => next.delete(r.id));
    else this.tenants().forEach((r) => next.set(r.id, r));
    this.selected.set(next);
  }

  clearSelection(): void {
    this.selected.set(new Map());
  }

  /** How many selected tenants the action would touch. */
  bulkCount(action: BulkAction): number {
    return applicable(action, this.selectedRows()).length;
  }

  onBulkFinished(result: BulkResult): void {
    // Keep only the ones that failed selected, so they can be retried.
    const next = new Map<string, TenantRow>();
    for (const f of result.failed) {
      const row = this.selected().get(f.id);
      if (row) next.set(f.id, row);
    }
    this.selected.set(next);
    const id = this.detailId();
    if (id && result.action === 'delete' && result.done.includes(id)) this.closeDetail();
    if (result.done.length && result.action !== 'nudge') this.reloadAll();
    const label = {
      suspend: 'suspended',
      activate: 'reactivated',
      delete: 'deleted',
      nudge: 'nudged',
    }[result.action];
    this.showToast(
      `${result.done.length} tenant${result.done.length === 1 ? '' : 's'} ${label}${
        result.failed.length ? `, ${result.failed.length} failed` : ''
      }`,
      result.failed.length > 0 && !result.done.length,
    );
  }

  /**
   * The CSV export filters by search only, so each selected tenant is exported by its
   * e-mail and the rows are joined under one header.
   */
  exportSelected(): void {
    const rows = this.selectedRows();
    if (!rows.length || this.exportingSelected()) return;
    this.exportingSelected.set(true);
    from(rows)
      .pipe(
        concatMap((row) =>
          this.tenantsApi.export({ search: row.email }).pipe(
            concatMap((blob) => from(blob.text())),
            map((text) => ({ row, text })),
          ),
        ),
        toArray(),
      )
      .subscribe({
        next: (parts) => {
          this.exportingSelected.set(false);
          saveFile(
            new Blob([joinCsv(parts)], { type: 'text/csv' }),
            `tenants-selected-${new Date().toISOString().slice(0, 10)}.csv`,
          );
          this.showToast(`Exported ${rows.length} tenant${rows.length === 1 ? '' : 's'}`);
        },
        error: (err) => {
          this.exportingSelected.set(false);
          this.showToast(apiErrorMessage(err, 'Couldn’t export the selected tenants.'), true);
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

/**
 * One CSV from per-tenant exports: the first header, then each part's rows that mention
 * that tenant's e-mail (a search can also match others), without duplicates.
 */
export function joinCsv(parts: { row: TenantRow; text: string }[]): string {
  let header = '';
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const { row, text } of parts) {
    const [first, ...rest] = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (!header && first) header = first;
    const email = row.email.toLowerCase();
    for (const line of rest) {
      if (!line.trim() || seen.has(line) || !line.toLowerCase().includes(email)) continue;
      seen.add(line);
      lines.push(line);
    }
  }
  return [header, ...lines].join('\r\n') + '\r\n';
}
