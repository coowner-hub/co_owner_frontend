import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatMoney } from '../../../../../shared/utils/money';
import {
  COST_SORTS,
  CostQuery,
  CostRow,
  CostTotals,
  MessagingPeriod,
} from '../../../models/campaign.model';
import { CampaignsService } from '../../../services/campaigns.service';

const PAGE_SIZE = 20;

/** "Costs": WhatsApp cost by tenant, with the totals for the window. */
@Component({
  selector: 'app-messaging-costs',
  standalone: true,
  imports: [DecimalPipe, RouterLink],
  templateUrl: './messaging-costs.html',
  styleUrl: '../messaging-tabs.css',
})
export class MessagingCosts {
  private readonly api = inject(CampaignsService);

  readonly period = input<MessagingPeriod>({ range: 'today' });
  /** "Today", "Last 7 days" or "1 Dec – 15 Dec", from the page's filters. */
  readonly periodLabel = input('Today');
  readonly industry = input('');

  readonly sorts = COST_SORTS;
  readonly formatMoney = formatMoney;

  readonly rows = signal<CostRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly totals = signal<CostTotals | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');

  readonly search = signal('');
  readonly sort = signal('');
  readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  /** Presets read in lower case ("all tenants, last 7 days"); dates keep their capitals. */
  readonly rangeLabel = computed(() => {
    const label = this.periodLabel();
    return /^\d/.test(label) ? label : label.toLowerCase();
  });

  /** Cost per message from the totals, or worked out from them. */
  readonly costPerMessage = computed(() => {
    const t = this.totals();
    if (!t) return null;
    if (t.costPerMessage !== null) return t.costPerMessage;
    return t.cost !== null && t.messages ? t.cost / t.messages : null;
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

  private query(): CostQuery {
    return {
      ...this.period(),
      industry: this.industry(),
      search: this.search().trim(),
      sort: this.sort(),
    };
  }

  hasFilters(): boolean {
    return !!(this.search().trim() || this.sort());
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.costs({ ...this.query(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta, extra }) => {
        this.rows.set(data);
        this.meta.set(meta);
        this.totals.set(extra);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load message costs.'));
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

  setSort(value: string): void {
    this.sort.set(value);
    this.reload();
  }

  clearFilters(): void {
    this.search.set('');
    this.sort.set('');
    this.reload();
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

  exportCsv(): Observable<Blob> {
    return this.api.exportCosts(this.query());
  }
}
