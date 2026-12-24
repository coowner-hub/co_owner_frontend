import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatMoney } from '../../../../shared/utils/money';
import {
  AT_RISK_REASON_LABELS,
  AtRiskReasonCode,
  AtRiskTenant,
  DASHBOARD_RANGES,
  DASHBOARD_RANGE_LABELS,
  DashboardRange,
  DashboardSummary,
  IndustryRevenue,
  Metric,
  MrrMovement,
  PlanBreakdown,
  RiskLevel,
} from '../../models/dashboard.model';
import { DashboardService } from '../../services/dashboard.service';

/** Months the MRR movement chart covers, and at-risk tenants listed. */
const CHART_MONTHS = 6;
const AT_RISK_LIMIT = 5;

interface Kpi {
  label: string;
  value: string;
  note: string;
  tone: 'positive' | 'negative' | 'neutral';
  icon: 'mrr' | 'tenants' | 'churn' | 'overdue';
  link?: { path: string; query?: Record<string, string> };
}

/** "vs 30 days ago", for KPI notes. */
const RANGE_COMPARISON: Record<DashboardRange, string> = {
  '7d': 'vs 7 days ago',
  '30d': 'vs 30 days ago',
  '90d': 'vs 90 days ago',
  '12m': 'vs 12 months ago',
};

const RISK_BADGES: Record<RiskLevel, { label: string; css: string }> = {
  HIGH: { label: 'High', css: 'badge-danger' },
  MEDIUM: { label: 'Medium', css: 'badge-warning' },
  LOW: { label: 'Low', css: 'badge-neutral' },
};

/** Platform overview from the `/super-admin/dashboard/*` endpoints. */
@Component({
  selector: 'app-super-admin-dashboard',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  private readonly api = inject(DashboardService);
  private readonly auth = inject(AuthService);

  readonly formatMoney = formatMoney;
  readonly compact = compactMoney;
  readonly ranges = DASHBOARD_RANGES;
  readonly rangeLabels = DASHBOARD_RANGE_LABELS;
  readonly riskBadges = RISK_BADGES;

  readonly canView = this.auth.can('DASHBOARD', 'VIEW');
  readonly canCreate = this.auth.can('TENANTS', 'EDIT');

  constructor() {
    if (!this.canView) return;
    this.loadSummary();
    this.loadMovement();
    this.loadAtRisk();
    this.loadIndustries();
    this.loadPlans();
  }

  // ---------- KPIs ----------

  readonly range = signal<DashboardRange>('30d');
  readonly summary = signal<DashboardSummary | null>(null);
  readonly summaryError = signal('');

  loadSummary(): void {
    this.summaryError.set('');
    this.api.summary(this.range()).subscribe({
      next: (s) => this.summary.set(s),
      error: (err) => this.summaryError.set(apiErrorMessage(err, 'Couldn’t load the key figures.')),
    });
  }

  setRange(value: string): void {
    if (!(DASHBOARD_RANGES as readonly string[]).includes(value)) return;
    this.range.set(value as DashboardRange);
    this.summary.set(null);
    this.loadSummary();
  }

  readonly kpis = computed<Kpi[]>(() => {
    const s = this.summary();
    const vs = RANGE_COMPARISON[this.range()];
    const cur = s?.currency ?? 'INR';
    const loading = '…';

    const mrr: Kpi = {
      label: 'MRR',
      value: s?.mrr.value != null ? formatMoney(s.mrr.value, cur) : s ? '—' : loading,
      note: s ? percentNote(s.mrr, vs) : '',
      tone: s ? trendTone(s.mrr.changePercent) : 'neutral',
      icon: 'mrr',
      link: { path: '/super-admin/plans' },
    };

    const delta = metricDelta(s?.activeTenants);
    const tenantNotes: string[] = [];
    if (delta !== null) tenantNotes.push(`${signed(delta)} ${vs}`);
    if (s?.newTenants != null) tenantNotes.push(`${s.newTenants} new`);
    const active: Kpi = {
      label: 'Active tenants',
      value: s?.activeTenants.value != null ? String(s.activeTenants.value) : s ? '—' : loading,
      note: tenantNotes.join(' · '),
      tone: delta === null ? 'neutral' : delta >= 0 ? 'positive' : 'negative',
      icon: 'tenants',
      link: { path: '/super-admin/tenants' },
    };

    const rate = s?.churnRate;
    const ptsChange =
      rate?.value != null && rate.previous != null
        ? Math.round((rate.value - rate.previous) * 10) / 10
        : null;
    const churnNotes: string[] = [];
    if (ptsChange !== null) churnNotes.push(`${signed(ptsChange)} pts ${vs}`);
    if (s?.churnedTenants != null) {
      churnNotes.push(`${s.churnedTenants} tenant${s.churnedTenants === 1 ? '' : 's'} left`);
    }
    if (s?.trialConversion != null) churnNotes.push(`${s.trialConversion}% trials converted`);
    const churn: Kpi = {
      label: 'Churn',
      value: rate?.value != null ? `${rate.value}%` : s ? '—' : loading,
      note: churnNotes.join(' · '),
      // Less churn is good.
      tone: ptsChange === null ? 'neutral' : ptsChange <= 0 ? 'positive' : 'negative',
      icon: 'churn',
    };

    const o = s?.overdue;
    const overdueNotes: string[] = [];
    if (o?.tenants != null) overdueNotes.push(`${o.tenants} tenant${o.tenants === 1 ? '' : 's'}`);
    if (o?.branches != null) {
      overdueNotes.push(`${o.branches} branch${o.branches === 1 ? '' : 'es'}`);
    }
    if (o?.oldestDays != null) overdueNotes.push(`oldest ${o.oldestDays} days`);
    const overdueCount = o?.branches ?? o?.tenants ?? null;
    const overdue: Kpi = {
      label: 'Overdue',
      value:
        o?.amount != null
          ? formatMoney(o.amount, cur)
          : overdueCount !== null
            ? String(overdueCount)
            : s
              ? '—'
              : loading,
      note: overdueNotes.join(', '),
      tone: (o?.amount ?? overdueCount ?? 0) > 0 ? 'negative' : 'neutral',
      icon: 'overdue',
    };

    return [mrr, active, churn, overdue];
  });

  // ---------- MRR movement ----------

  readonly movement = signal<MrrMovement | null>(null);
  readonly movementError = signal('');

  loadMovement(): void {
    this.movementError.set('');
    this.api.mrrMovement(CHART_MONTHS).subscribe({
      next: (m) => this.movement.set(m),
      error: (err) =>
        this.movementError.set(apiErrorMessage(err, 'Couldn’t load the MRR movement.')),
    });
  }

  readonly chart = computed<MrrChart | null>(() => {
    const m = this.movement();
    if (!m?.months.length) return null;
    return buildChart(
      m.months.map((month) => ({
        month: month.month,
        label: month.label,
        amount: month.mrr,
        partial: month.partial,
      })),
    );
  });

  /** The latest month's movement, for the legend under the chart. */
  readonly latest = computed(() => {
    const months = this.movement()?.months ?? [];
    const last = months[months.length - 1];
    if (!last) return null;
    return { ...last, net: last.new + last.expansion - last.contraction - last.churn };
  });

  // ---------- At-risk tenants ----------

  readonly atRisk = signal<AtRiskTenant[] | null>(null);
  readonly atRiskTotal = signal(0);
  readonly atRiskError = signal('');

  loadAtRisk(): void {
    this.atRiskError.set('');
    this.api.atRisk({ limit: AT_RISK_LIMIT }).subscribe({
      next: ({ data, meta }) => {
        this.atRisk.set(data);
        this.atRiskTotal.set(meta.totalRecords);
      },
      error: (err) => this.atRiskError.set(apiErrorMessage(err, 'Couldn’t load at-risk tenants.')),
    });
  }

  /** The first reason in the API's words if it sent them, else ours, plus how many more. */
  riskReason(tenant: AtRiskTenant): string {
    const [first, ...rest] = tenant.reasons;
    if (!first) return 'Flagged as at risk';
    const text =
      first.detail || AT_RISK_REASON_LABELS[first.code as AtRiskReasonCode] || first.code;
    return rest.length ? `${text} · +${rest.length} more` : text;
  }

  riskTitle(tenant: AtRiskTenant): string {
    const reasons = tenant.reasons
      .map((r) => r.detail || AT_RISK_REASON_LABELS[r.code as AtRiskReasonCode] || r.code)
      .join('\n');
    return tenant.score !== null ? `Risk score ${tenant.score}/100\n${reasons}` : reasons;
  }

  // ---------- Revenue by industry ----------

  readonly industries = signal<IndustryRevenue[] | null>(null);
  readonly industriesError = signal('');

  loadIndustries(): void {
    this.industriesError.set('');
    this.api.revenueByIndustry().subscribe({
      next: (rows) => this.industries.set(rows),
      error: (err) =>
        this.industriesError.set(apiErrorMessage(err, 'Couldn’t load revenue by industry.')),
    });
  }

  /** Share of MRR per industry, largest first. Falls back on tenant counts when nobody pays yet. */
  readonly industryRows = computed(() => {
    const rows = (this.industries() ?? []).filter((r) => r.mrr > 0 || r.activeTenants > 0);
    const totalMrr = rows.reduce((sum, r) => sum + r.mrr, 0);
    const totalTenants = rows.reduce((sum, r) => sum + r.activeTenants, 0) || 1;
    return rows
      .map((r) => ({
        ...r,
        percent: Math.round(
          totalMrr > 0 ? (r.mrr / totalMrr) * 100 : (r.activeTenants / totalTenants) * 100,
        ),
      }))
      .sort((a, b) => b.percent - a.percent || b.activeTenants - a.activeTenants);
  });

  // ---------- Tenants by plan ----------

  readonly plans = signal<PlanBreakdown[] | null>(null);
  readonly plansError = signal('');

  loadPlans(): void {
    this.plansError.set('');
    this.api.tenantsByPlan().subscribe({
      next: (rows) => this.plans.set(rows),
      error: (err) => this.plansError.set(apiErrorMessage(err, 'Couldn’t load tenants by plan.')),
    });
  }

  readonly planRows = computed(() => {
    const rows = this.plans() ?? [];
    const max = Math.max(0, ...rows.map((r) => r.tenants));
    return rows.map((r) => ({ ...r, lead: max > 0 && r.tenants === max }));
  });

  planTitle(row: PlanBreakdown): string {
    const parts = [];
    if (row.branches !== null) parts.push(`${row.branches} branches`);
    if (row.mrr !== null) parts.push(`${formatMoney(row.mrr)} MRR`);
    return parts.join(' · ');
  }
}

// ---------- KPI helpers ----------

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

function metricDelta(m: Metric | undefined): number | null {
  return m?.value != null && m.previous != null ? m.value - m.previous : null;
}

function percentNote(m: Metric, vs: string): string {
  return m.changePercent === null ? '' : `${signed(m.changePercent)}% ${vs}`;
}

function trendTone(change: number | null): Kpi['tone'] {
  if (change === null || change === 0) return 'neutral';
  return change > 0 ? 'positive' : 'negative';
}

// ---------- Chart helpers (exported for the spec) ----------

export interface ChartMonth {
  /** "Dec" */
  month: string;
  /** "December 2026" */
  label: string;
  amount: number;
  /** The current month, still running. */
  partial: boolean;
}

export interface MrrChart {
  width: number;
  height: number;
  points: (ChartMonth & { x: number; y: number; change: number | null })[];
  line: string;
  area: string;
  gridlines: { value: number; y: number; label: string }[];
  peak: ChartMonth;
}

/** ₹45K, ₹1.2L, ₹3.4Cr. Negative amounts keep their sign. */
export function compactMoney(value: number): string {
  if (value < 0) return `-${compactMoney(-value)}`;
  if (value >= 1e7) return `₹${trim(value / 1e7)}Cr`;
  if (value >= 1e5) return `₹${trim(value / 1e5)}L`;
  if (value >= 1e3) return `₹${trim(value / 1e3)}K`;
  return `₹${Math.round(value)}`;
}

function trim(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

/** SVG geometry for the line chart; points sit at the centre of equal-width columns. */
export function buildChart(months: ChartMonth[]): MrrChart {
  const width = 600;
  const height = 180;
  const top = 26;
  const bottom = 12;
  const peak = months.reduce((best, m) => (m.amount > best.amount ? m : best), months[0]);
  const step = niceStep(peak.amount / 3);
  const max = Math.max(step, Math.ceil(peak.amount / step) * step);
  const column = width / months.length;
  const y = (value: number) => top + ((max - value) / max) * (height - top - bottom);

  const points = months.map((m, i) => {
    const previous = months[i - 1]?.amount;
    const change = previous ? ((m.amount - previous) / previous) * 100 : null;
    return {
      ...m,
      x: column * (i + 0.5),
      y: y(m.amount),
      change: change === null ? null : Math.round(change * 10) / 10,
    };
  });
  const line = points
    .map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1))
    .join(' ');
  const last = points[points.length - 1];
  const area = `${line} L${last.x.toFixed(1)} ${height} L${points[0].x.toFixed(1)} ${height} Z`;
  const gridlines = [];
  for (let value = 0; value <= max; value += step) {
    gridlines.push({ value, y: y(value), label: compactMoney(value) });
  }
  return { width, height, points, line, area, gridlines, peak };
}

/** 1, 2 or 5 × a power of ten, at least `raw`. */
function niceStep(raw: number): number {
  if (raw <= 0) return 1000;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}
