/** Periods `GET /super-admin/dashboard/summary` compares against. */
export const DASHBOARD_RANGES = ['7d', '30d', '90d', '12m'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DASHBOARD_RANGE_LABELS: Record<DashboardRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  '12m': 'Last 12 months',
};

/** A figure now and at the start of the range. Missing values are `null`. */
export interface Metric {
  value: number | null;
  previous: number | null;
  /** Percent change, from the API or worked out from `previous`. */
  changePercent: number | null;
}

/**
 * `GET /super-admin/dashboard/summary`, normalised. The spec leaves `data` untyped, so
 * `readSummary()` accepts several likely field names.
 */
export interface DashboardSummary {
  currency: string;
  /** Before tax; yearly plans count as price / 12. */
  mrr: Metric;
  activeTenants: Metric;
  newTenants: number | null;
  churnedTenants: number | null;
  /** Percent of tenants lost in the range. */
  churnRate: Metric;
  /** Percent of trials that became paid. */
  trialConversion: number | null;
  overdue: {
    branches: number | null;
    tenants: number | null;
    amount: number | null;
    oldestDays: number | null;
  };
  /** Revenue collected in the range. */
  collected: number | null;
}

/** One calendar month (India time) from `GET /super-admin/dashboard/mrr-movement`. */
export interface MrrMonth {
  /** "2026-12", or whatever the API sent when it isn't a date. */
  key: string;
  /** "Dec" */
  month: string;
  /** "December 2026" */
  label: string;
  /** MRR at the end of the month (so far, for the current one). */
  mrr: number;
  new: number;
  expansion: number;
  /** Positive amounts; shown with a minus sign. */
  contraction: number;
  churn: number;
  /** The current month, still running. */
  partial: boolean;
}

export interface MrrMovement {
  currency: string;
  months: MrrMonth[];
}

/** `GET /super-admin/dashboard/revenue-by-industry`. */
export interface IndustryRevenue {
  code: string;
  name: string;
  mrr: number;
  activeTenants: number;
}

/** `GET /super-admin/dashboard/tenants-by-plan`. */
export interface PlanBreakdown {
  id: string;
  name: string;
  tenants: number;
  branches: number | null;
  mrr: number | null;
}

export const AT_RISK_REASONS = [
  'PAST_DUE',
  'TRIAL_ENDING',
  'RECENTLY_EXPIRED',
  'INACTIVE_OWNER',
  'AUTOPAY_FAILING',
  'SUPPORT_ISSUES',
  'MESSAGE_FAILURES',
] as const;
export type AtRiskReasonCode = (typeof AT_RISK_REASONS)[number];

export const AT_RISK_REASON_LABELS: Record<AtRiskReasonCode, string> = {
  PAST_DUE: 'Payment overdue',
  TRIAL_ENDING: 'Trial ends within 3 days',
  RECENTLY_EXPIRED: 'Subscription expired recently',
  INACTIVE_OWNER: 'No owner logins for 14 days',
  AUTOPAY_FAILING: 'Autopay failing',
  SUPPORT_ISSUES: 'Urgent or late support tickets',
  MESSAGE_FAILURES: 'Message failures over 20% this week',
};

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface AtRiskReason {
  code: string;
  /** The API's own wording for this tenant, e.g. "Payment overdue 8 days", if it sends one. */
  detail: string;
}

/** A row of `GET /super-admin/dashboard/at-risk`. */
export interface AtRiskTenant {
  tenantId: string;
  name: string;
  industry: string;
  /** 0–100, higher is riskier. */
  score: number | null;
  level: RiskLevel;
  reasons: AtRiskReason[];
}
