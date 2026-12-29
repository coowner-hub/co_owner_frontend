import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { PaginationMeta } from '../../../../core/models/api.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { Industry } from '../../models/industry.model';
import {
  NudgeChannel,
  ONBOARDING_RANGES,
  ONBOARDING_RANGE_LABELS,
  ONBOARDING_STAGE_HINTS,
  ONBOARDING_STEPS,
  ONBOARDING_STEP_HINTS,
  ONBOARDING_STEP_LABELS,
  ONBOARDING_STEP_NAMES,
  OnboardingRange,
  OnboardingRow,
  OnboardingStage,
  OnboardingStep,
  OnboardingSummary,
  stagesReached,
  stepOf,
} from '../../models/onboarding.model';
import { IndustriesService } from '../../services/industries.service';
import { OnboardingService } from '../../services/onboarding.service';

/** The API's page-size limit; the list loads this many and offers "Load more". */
const PAGE_SIZE = 100;

interface FunnelStep {
  step: OnboardingStep;
  label: string;
  hint: string;
  /** From `meta.columns`, so it counts tenants not loaded yet. */
  count: number;
}

type ListEntry =
  | { type: 'group'; key: string; title: string; count: number; stuck: boolean }
  | { type: 'row'; key: string; item: OnboardingRow };

/** Where every new tenant is in onboarding, who is stuck, and a nudge to move them on. */
@Component({
  selector: 'app-super-admin-onboarding',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding-board.css',
})
export class Onboarding {
  private readonly api = inject(OnboardingService);
  private readonly industriesApi = inject(IndustriesService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly steps = ONBOARDING_STEPS;
  readonly stepNames = ONBOARDING_STEP_NAMES;
  readonly stageHints = ONBOARDING_STAGE_HINTS;
  readonly stepOf = stepOf;
  readonly ranges = ONBOARDING_RANGES;
  readonly rangeLabels = ONBOARDING_RANGE_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;

  readonly canView = this.auth.can('TENANTS', 'VIEW');
  readonly canNudge = this.auth.can('TENANTS', 'EDIT');

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // The old provisioning wizard lived at ?provision; tenants are now created on the Tenants page.
    const route = inject(ActivatedRoute);
    if (route.snapshot.queryParamMap.has('provision')) {
      inject(Router).navigate(['/super-admin/tenants'], {
        queryParams: { new: 1 },
        replaceUrl: true,
      });
    }
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toastTimer);
      clearTimeout(this.searchTimer);
    });
    if (!this.canView) return;
    this.load();
    this.industriesApi.list().subscribe({
      next: (list) => this.industries.set(list),
      error: () => undefined,
    });
  }

  // ---------- Filters ----------

  readonly range = signal<OnboardingRange>('30d');
  readonly industry = signal('');
  readonly search = signal('');
  readonly stuckOnly = signal(false);
  /** The funnel step picked, if any (sent as the API's `stage` filter). */
  readonly step = signal<OnboardingStep | ''>('');
  readonly industries = signal<Industry[]>([]);

  readonly hasFilters = computed(
    () => !!this.search().trim() || !!this.industry() || this.stuckOnly() || !!this.step(),
  );

  /** Click a funnel step to show only that step; click it again to show all. */
  setStep(step: OnboardingStep): void {
    this.step.update((current) => (current === step ? '' : step));
    this.loadPipeline();
  }

  setRange(value: string): void {
    this.range.set(value as OnboardingRange);
    this.load();
  }

  setIndustry(value: string): void {
    this.industry.set(value);
    this.load();
  }

  setSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadPipeline(), 300);
  }

  toggleStuck(): void {
    this.stuckOnly.update((v) => !v);
    this.loadPipeline();
  }

  clearFilters(): void {
    this.search.set('');
    this.industry.set('');
    this.stuckOnly.set(false);
    this.step.set('');
    this.load();
  }

  // ---------- Data ----------

  readonly summary = signal<OnboardingSummary | null>(null);
  readonly summaryError = signal('');
  readonly rows = signal<OnboardingRow[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly columnCounts = signal<Record<string, number>>({});
  readonly loading = signal(true);
  readonly loadError = signal('');

  load(): void {
    this.loadSummary();
    this.loadPipeline();
  }

  loadSummary(): void {
    this.summaryError.set('');
    this.api.summary(this.range(), this.industry()).subscribe({
      next: (s) => this.summary.set(s),
      error: (err) =>
        this.summaryError.set(apiErrorMessage(err, 'Couldn’t load the onboarding figures.')),
    });
  }

  loadPipeline(page = 1): void {
    this.loading.set(true);
    this.loadError.set('');
    const step = this.step();
    // A step lists everyone who reached it. The API filters by one stage, so ask for each stage
    // from that step on and join the pages; Created is everyone, so it sends no stage at all.
    const stages: (OnboardingStage | undefined)[] =
      step && step !== 'CREATED' ? stagesReached(step) : [undefined];
    const query = {
      range: this.range(),
      industry: this.industry(),
      search: this.search().trim(),
      stuck: this.stuckOnly() || undefined,
      page,
      limit: PAGE_SIZE,
    };
    forkJoin(stages.map((stage) => this.api.pipeline({ ...query, stage }))).subscribe({
      next: (pages) => {
        const data = pages.flatMap((p) => p.data);
        const meta: PaginationMeta = {
          ...pages[0].meta,
          totalRecords: pages.reduce((sum, p) => sum + (p.meta?.totalRecords ?? 0), 0),
          hasNextPage: pages.some((p) => p.meta?.hasNextPage),
        };
        const columns = pages[0].columns;
        this.rows.set(page === 1 ? data : [...this.rows(), ...data]);
        this.meta.set(meta);
        this.columnCounts.set(columns);
        this.loading.set(false);
        // Keep the open drawer in step with the fresh data.
        const open = this.selected();
        if (open) this.selected.set(this.rows().find((r) => r.tenantId === open.tenantId) ?? open);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load the pipeline.'));
        this.loading.set(false);
      },
    });
  }

  /**
   * The funnel above the list: how many tenants reached each step (it or a later one), from
   * `meta.columns` when given.
   */
  readonly funnel = computed<FunnelStep[]>(() => {
    const rows = this.rows();
    const counts = this.columnCounts();
    return ONBOARDING_STEPS.map((step) => ({
      step,
      label: ONBOARDING_STEP_LABELS[step],
      hint: ONBOARDING_STEP_HINTS[step],
      count: stagesReached(step).reduce(
        (sum, stage) => sum + (counts[stage] ?? rows.filter((r) => r.stage === stage).length),
        0,
      ),
    }));
  });

  /** Stuck tenants are listed first, under their own heading. */
  readonly stuckRows = computed(() => this.rows().filter((r) => r.stuck));
  readonly onTrackRows = computed(() => this.rows().filter((r) => !r.stuck));
  readonly stuckCount = computed(() => {
    const counts = this.columnCounts();
    return counts['STUCK'] ?? counts['stuck'] ?? this.stuckRows().length;
  });

  /** The list's rows in order: "Stuck" and "On track" headings (when both exist) and tenants. */
  readonly entries = computed<ListEntry[]>(() => {
    const stuck = this.stuckRows();
    const onTrack = this.onTrackRows();
    const rows = (list: OnboardingRow[]): ListEntry[] =>
      list.map((item) => ({ type: 'row', key: item.tenantId, item }));
    if (!stuck.length) return rows(onTrack);
    return [
      { type: 'group', key: 'g-stuck', title: 'Stuck', count: this.stuckCount(), stuck: true },
      ...rows(stuck),
      ...(onTrack.length
        ? [
            {
              type: 'group',
              key: 'g-on-track',
              title: 'On track',
              count: onTrack.length,
              stuck: false,
            } as ListEntry,
          ]
        : []),
      ...rows(onTrack),
    ];
  });

  readonly kpis = computed(() => {
    const s = this.summary();
    const counts = this.columnCounts();
    return {
      signedUp: s?.signedUp ?? this.meta()?.totalRecords ?? null,
      activationRate: s?.activationRate ?? null,
      daysToFirstBill: s?.daysToFirstBill ?? null,
      stuck: s?.stuck ?? (counts['STUCK'] as number | undefined) ?? null,
    };
  });

  /** The card's badge: days since sign-up, coloured by how worried to be. */
  waiting(row: OnboardingRow): { text: string; tone: string } {
    const days = row.daysSinceSignup;
    const text = days === null ? '—' : days === 0 ? 'Today' : days === 1 ? 'Day 1' : `Day ${days}`;
    if (row.stuck) return { text, tone: 'danger' };
    if (stepOf(row.stage) === 'ACTIVE') return { text, tone: 'success' };
    if (days !== null && days >= 3) return { text, tone: 'warning' };
    return { text, tone: 'neutral' };
  }

  stepIndex(stage: OnboardingStage): number {
    return ONBOARDING_STEPS.indexOf(stepOf(stage));
  }

  // ---------- Detail + nudge ----------

  readonly selected = signal<OnboardingRow | null>(null);
  readonly nudging = signal(false);
  readonly nudgeError = signal('');
  /** The API refused because of the 24-hour limit; offer to send anyway. */
  readonly needsForce = signal(false);

  readonly nudgeForm = this.fb.group({
    channel: ['BOTH' as NudgeChannel],
    note: ['', Validators.maxLength(500)],
  });

  open(row: OnboardingRow): void {
    this.selected.set(row);
    this.nudgeForm.reset({ channel: 'BOTH', note: '' });
    this.nudgeError.set('');
    this.needsForce.set(false);
  }

  @HostListener('document:keydown.escape')
  closeDetail(): void {
    this.selected.set(null);
  }

  nudge(force = false): void {
    const row = this.selected();
    if (!row?.tenantId || this.nudging()) return;
    const { channel, note } = this.nudgeForm.getRawValue();
    this.nudging.set(true);
    this.nudgeError.set('');
    this.api
      .nudge(row.tenantId, { channel, note: note.trim() || undefined, ...(force ? { force } : {}) })
      .subscribe({
        next: () => {
          this.nudging.set(false);
          this.needsForce.set(false);
          this.showToast(`${row.name} nudged about: ${row.nextStep || 'their next step'}`);
          this.loadPipeline();
        },
        error: (err) => {
          this.nudging.set(false);
          const conflict = err instanceof HttpErrorResponse && err.status === 409;
          this.needsForce.set(conflict && row.stage !== 'ACTIVE');
          this.nudgeError.set(apiErrorMessage(err, 'Couldn’t send the nudge.'));
        },
      });
  }

  telLink(phone: string): string {
    return 'tel:' + phone.replace(/\s/g, '');
  }

  private showToast(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
