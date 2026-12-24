import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { LowerCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDate, formatDateTime } from '../../../../../shared/utils/date-format';
import { formatMoney } from '../../../../../shared/utils/money';
import {
  BillingSummary,
  DUE_STATE_LABELS,
  DUE_STATES,
  DueRow,
  DueState,
} from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';
import type { BillingTab } from '../billing';

const PAGE_SIZE = 20;
type Channel = 'BOTH' | 'EMAIL' | 'WHATSAPP';

/** This month's collections and the branches to collect from. */
@Component({
  selector: 'app-billing-collections',
  standalone: true,
  imports: [RouterLink, LowerCasePipe],
  templateUrl: './billing-collections.html',
  styleUrl: '../billing.css',
})
export class BillingCollections {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);

  readonly notify = output<{ message: string; error?: boolean }>();
  readonly openTab = output<BillingTab>();

  readonly states = DUE_STATES;
  readonly stateLabels = DUE_STATE_LABELS;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly canRemind = this.auth.can('BILLING', 'EDIT');

  readonly summary = signal<BillingSummary | null>(null);
  readonly summaryError = signal('');

  readonly state = signal<DueState>('DUE_SOON');
  readonly days = signal<number | ''>('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly rows = signal<DueRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');

  readonly channel = signal<Channel>('BOTH');
  /** Branch id of the reminder being sent. */
  readonly reminding = signal<string | null>(null);
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    this.loadSummary();
    this.load();
  }

  loadSummary(): void {
    this.summaryError.set('');
    this.api.summary().subscribe({
      next: (s) => this.summary.set(s),
      error: (err) => this.summaryError.set(apiErrorMessage(err, 'Couldn’t load the figures.')),
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .dues({
        state: this.state(),
        days: this.days() || undefined,
        search: this.search().trim() || undefined,
        page: this.page(),
        limit: PAGE_SIZE,
      })
      .subscribe({
        next: ({ data, meta }) => {
          this.rows.set(data);
          this.meta.set(meta);
          this.loading.set(false);
        },
        error: (err) => {
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load the branches to collect from.'));
          this.loading.set(false);
        },
      });
  }

  /** How many branches each state has, from the summary cards. */
  count(state: DueState): number | null {
    const s = this.summary();
    if (!s) return null;
    return {
      DUE_SOON: s.dueIn7Days,
      TRIAL_ENDING: s.trialsEndingIn7Days,
      PAST_DUE: s.pastDue,
      EXPIRED: s.expiredLast30Days,
    }[state];
  }

  setState(state: DueState): void {
    this.state.set(state);
    this.page.set(1);
    this.load();
  }

  setDays(value: string): void {
    this.days.set(value ? Number(value) : '');
    this.page.set(1);
    this.load();
  }

  setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  remind(row: DueRow): void {
    const branchId = row.branch?.id;
    if (!branchId || this.reminding()) return;
    this.reminding.set(branchId);
    this.api.remind(branchId, this.channel()).subscribe({
      next: (res) => {
        this.reminding.set(null);
        const sent = res.reminders.filter((r) => r.status === 'SENT').length;
        const skipped = res.skipped.map((s) => `${s.channel}: ${s.reason}`).join('; ');
        this.notify.emit({
          message: `Reminder sent to ${row.branch?.name ?? 'the branch'}${sent > 1 ? ` (${sent} messages)` : ''}${skipped ? `. Skipped ${skipped}` : ''}`,
        });
        this.load();
      },
      error: (err) => {
        this.reminding.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t send the reminder.'),
          error: true,
        });
      },
    });
  }

  tone(state: DueState): string {
    return { DUE_SOON: 'warning', TRIAL_ENDING: 'info', PAST_DUE: 'danger', EXPIRED: 'neutral' }[
      state
    ];
  }

  /** "in 3 days", "today", "2 days ago". */
  daysText(row: DueRow): string {
    const d = row.daysLeft;
    if (d === null) return '';
    if (d === 0) return 'today';
    return d > 0 ? `in ${d} day${d === 1 ? '' : 's'}` : `${-d} day${d === -1 ? '' : 's'} ago`;
  }
}
