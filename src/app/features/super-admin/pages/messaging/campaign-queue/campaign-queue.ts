import {
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_TONES,
  CampaignQuery,
  CampaignRow,
  QUALITIES,
  QUALITY_LABELS,
  QUALITY_TONES,
  Quality,
  SUBMITTED_OPTIONS,
} from '../../../models/campaign.model';
import { CampaignsService } from '../../../services/campaigns.service';

const PAGE_SIZE = 20;

/** "11:42 am" today, "Yesterday", else "22 Dec". */
export function submittedLabel(iso: string | null, now = new Date()): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days === 0) {
    return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  }
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "Needs review": campaigns waiting for approval, with the history behind a status filter. */
@Component({
  selector: 'app-campaign-queue',
  standalone: true,
  imports: [DecimalPipe, RouterLink],
  templateUrl: './campaign-queue.html',
  styleUrl: '../messaging-tabs.css',
})
export class CampaignQueue {
  private readonly api = inject(CampaignsService);

  /** Industry code from the page header ('' = all). */
  readonly industry = input('');
  readonly notify = output<{ message: string; error?: boolean }>();
  /** Waiting campaigns, for the tab badge and the header card. */
  readonly counted = output<number>();

  readonly canEdit = inject(AuthService).can('MESSAGING', 'EDIT');
  readonly statuses = CAMPAIGN_STATUSES;
  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly statusTones = CAMPAIGN_STATUS_TONES;
  readonly qualities = QUALITIES;
  readonly qualityLabels = QUALITY_LABELS;
  readonly qualityTones = QUALITY_TONES;
  readonly submittedOptions = SUBMITTED_OPTIONS;
  readonly submittedLabel = submittedLabel;

  readonly rows = signal<CampaignRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly passedAllChecks = signal(0);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly exporting = signal(false);

  readonly search = signal('');
  readonly quality = signal<Quality | ''>('');
  readonly checks = signal<'ALL_PASSED' | 'HAS_ISSUES' | ''>('');
  readonly submitted = signal('');
  /** '' = the API's default, oldest first. */
  readonly sort = signal<'' | 'newest'>('');
  /** '' = waiting for review (the API's default). */
  readonly status = signal('');
  readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  /** Approve-all confirmation. */
  readonly confirmOpen = signal(false);
  readonly approving = signal(false);

  constructor() {
    effect(() => {
      this.industry();
      untracked(() => {
        this.page.set(1);
        this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  private query(): CampaignQuery {
    return {
      search: this.search().trim(),
      industry: this.industry(),
      quality: this.quality(),
      checks: this.checks(),
      submitted: this.submitted(),
      sort: this.sort(),
      status: this.status() as CampaignQuery['status'],
    };
  }

  /** The queue proper (not the history), where "approve all that passed" makes sense. */
  isQueue(): boolean {
    return !this.status() || this.status() === 'PENDING_REVIEW';
  }

  hasFilters(): boolean {
    return !!(
      this.search().trim() ||
      this.quality() ||
      this.checks() ||
      this.submitted() ||
      this.sort() ||
      this.status()
    );
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.campaigns({ ...this.query(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta, extra }) => {
        this.rows.set(data);
        this.meta.set(meta);
        this.passedAllChecks.set(
          extra.passedAllChecks ?? data.filter((r) => r.issues === 0).length,
        );
        // meta.needsReview counts the whole queue; without it, only an unfiltered queue's total does.
        if (extra.needsReview !== null) this.counted.emit(extra.needsReview);
        else if (this.isQueue() && !this.hasFilters()) this.counted.emit(meta.totalRecords);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load campaigns.'));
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

  setChecks(value: string): void {
    this.checks.set(value as 'ALL_PASSED' | 'HAS_ISSUES' | '');
    this.reload();
  }

  setSubmitted(value: string): void {
    this.submitted.set(value);
    this.reload();
  }

  setSort(value: string): void {
    this.sort.set(value === 'newest' ? 'newest' : '');
    this.reload();
  }

  setStatus(value: string): void {
    this.status.set(value);
    this.reload();
  }

  private reload(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    this.load();
  }

  clearFilters(): void {
    this.search.set('');
    this.quality.set('');
    this.checks.set('');
    this.submitted.set('');
    this.sort.set('');
    this.status.set('');
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  checksLabel(row: CampaignRow): string {
    if (row.issues === null) return '—';
    if (row.issues === 0) return 'All passed';
    return row.issues === 1 ? '1 issue' : `${row.issues} issues`;
  }

  checksTone(row: CampaignRow): string {
    if (row.issues === null) return 'neutral';
    if (row.issues === 0) return 'success';
    return row.issues === 1 ? 'warning' : 'danger';
  }

  statusLabel(status: string): string {
    return CAMPAIGN_STATUS_LABELS[status as keyof typeof CAMPAIGN_STATUS_LABELS] ?? status;
  }

  statusTone(status: string): string {
    return CAMPAIGN_STATUS_TONES[status as keyof typeof CAMPAIGN_STATUS_TONES] ?? 'neutral';
  }

  approvePassed(): void {
    this.approving.set(true);
    this.api.approvePassed().subscribe({
      next: ({ approved, skipped }) => {
        this.approving.set(false);
        this.confirmOpen.set(false);
        const note = skipped ? `, ${skipped} skipped` : '';
        this.notify.emit({
          message: `${approved} campaign${approved === 1 ? '' : 's'} approved${note}.`,
        });
        this.load();
      },
      error: (err) => {
        this.approving.set(false);
        this.confirmOpen.set(false);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t approve the campaigns.'),
          error: true,
        });
      },
    });
  }

  /** CSV of the list as filtered (called from the page's Export button). */
  exportCsv(): Observable<Blob> {
    return this.api.exportCampaigns(this.query());
  }
}
