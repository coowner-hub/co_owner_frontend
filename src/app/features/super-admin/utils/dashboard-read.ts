/**
 * Readers for the `/super-admin/dashboard/*` responses. The spec types their `data` only as
 * "object", so each field is looked up under the names the backend is likely to use, and a
 * missing one comes back as `null`/0 instead of breaking the page.
 */
import {
  AtRiskTenant,
  DashboardSummary,
  IndustryRevenue,
  Metric,
  MrrMonth,
  MrrMovement,
  PlanBreakdown,
  RiskLevel,
} from '../models/dashboard.model';
import { at, isObject, list, num, str } from '../../../shared/utils/read';

function percentChange(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null || previous === 0) return null;
  return Math.round(((value - previous) / previous) * 1000) / 10;
}

/**
 * A figure sent either as a plain number or as `{ current, previous, changePercent }`
 * (or similar), with an optional separate "previous" field on the parent.
 */
function metric(raw: unknown, keys: string[], previousKeys: string[] = []): Metric {
  const found = at(raw, ...keys);
  let value: number | null;
  let previous: number | null;
  let change: number | null = null;
  if (isObject(found)) {
    value = num(found, 'current', 'value', 'now', 'end', 'amount', 'total', 'count', 'rate');
    previous = num(found, 'previous', 'start', 'atStart', 'prior', 'before', 'startValue');
    change = num(found, 'changePercent', 'percentChange', 'changePct', 'growthPercent', 'growth');
    if (previous === null && value !== null) {
      const delta = num(found, 'change', 'delta', 'diff');
      if (delta !== null && change === null) previous = value - delta;
    }
  } else {
    value = num(raw, ...keys);
    previous = num(raw, ...previousKeys);
  }
  return { value, previous, changePercent: change ?? percentChange(value, previous) };
}

export function readSummary(data: unknown): DashboardSummary {
  const activeTenants = metric(
    data,
    ['activeTenants', 'tenants.active', 'active'],
    ['activeTenantsAtStart', 'previousActiveTenants', 'activeTenantsPrevious'],
  );
  const churnedTenants = num(
    data,
    'churnedTenants',
    'churned',
    'churn.tenants',
    'churn.count',
    'tenants.churned',
  );
  let churnRate = metric(
    data,
    ['churnRate', 'churn.rate', 'churn.percent', 'monthlyChurn', 'churnPercent'],
    ['previousChurnRate', 'churnRatePrevious'],
  );
  if (churnRate.value === null && churnedTenants !== null && activeTenants.previous) {
    churnRate = {
      value: Math.round((churnedTenants / activeTenants.previous) * 1000) / 10,
      previous: null,
      changePercent: null,
    };
  }
  return {
    currency: str(data, 'currency', 'mrr.currency') || 'INR',
    mrr: metric(data, ['mrr'], ['mrrAtStart', 'previousMrr', 'mrrPrevious']),
    activeTenants,
    newTenants: num(data, 'newTenants', 'new', 'tenants.new', 'newTenants.count'),
    churnedTenants,
    churnRate,
    trialConversion: num(
      data,
      'trialConversion.rate',
      'trialConversion.percent',
      'trialConversionRate',
      'trialConversion',
      'trials.conversionRate',
    ),
    overdue: {
      branches: num(data, 'overdue.branches', 'overdue.count', 'overdueBranches', 'pastDue'),
      tenants: num(data, 'overdue.tenants', 'overdueTenants'),
      amount: num(data, 'overdue.amount', 'overdue.total', 'overdueAmount'),
      oldestDays: num(data, 'overdue.oldestDays', 'overdue.maxDaysOverdue', 'overdueOldestDays'),
    },
    collected: num(
      data,
      'revenueCollected',
      'collected.amount',
      'collected',
      'revenue.collected',
      'revenue',
    ),
  };
}

/** "2026-12" or "2026-12-01…" → year and month; anything else gives `null`. */
function parseMonth(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})/.exec(key);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : null;
}

function readMonth(raw: unknown): MrrMonth {
  const key = str(raw, 'month', 'period', 'key', 'date', 'start', 'startDate');
  const date = parseMonth(key);
  const fallback = str(raw, 'label', 'name') || key;
  const amount = (...paths: string[]) => Math.abs(num(raw, ...paths) ?? 0);
  return {
    key,
    month: date ? date.toLocaleDateString('en-IN', { month: 'short' }) : fallback,
    label: date ? date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : fallback,
    mrr: num(raw, 'mrr', 'endMrr', 'closingMrr', 'mrr.end', 'end', 'total', 'value') ?? 0,
    new: amount('new', 'newMrr', 'new.amount', 'movement.new'),
    expansion: amount('expansion', 'expansionMrr', 'expansion.amount', 'movement.expansion'),
    contraction: amount(
      'contraction',
      'contractionMrr',
      'contraction.amount',
      'movement.contraction',
    ),
    churn: amount('churn', 'churnMrr', 'churned', 'churn.amount', 'movement.churn'),
    partial: at(raw, 'partial', 'isPartial') === true,
  };
}

export function readMrrMovement(data: unknown): MrrMovement {
  return {
    currency: str(data, 'currency') || 'INR',
    months: list(data, 'months', 'series', 'items', 'rows', 'data').map(readMonth),
  };
}

export function readIndustryRevenue(data: unknown): IndustryRevenue[] {
  return list(data, 'industries', 'items', 'rows', 'data').map((row) => {
    const code = str(row, 'code', 'industry.code', 'industryCode', 'businessType', 'key');
    return {
      code,
      name: str(row, 'name', 'industry.name', 'industryName', 'label') || code || 'Other',
      mrr: num(row, 'mrr', 'revenue', 'amount', 'mrr.amount') ?? 0,
      activeTenants: num(row, 'activeTenants', 'tenants', 'tenantCount', 'count') ?? 0,
    };
  });
}

export function readTenantsByPlan(data: unknown): PlanBreakdown[] {
  return list(data, 'plans', 'items', 'rows', 'data').map((row) => {
    const name = str(row, 'name', 'plan.name', 'planName', 'code', 'plan.code') || 'No plan';
    return {
      id: str(row, 'id', 'planId', 'plan.id', 'code', 'plan.code') || name,
      name,
      tenants: num(row, 'tenants', 'tenantCount', 'activeTenants', 'count') ?? 0,
      branches: num(row, 'branches', 'branchCount'),
      mrr: num(row, 'mrr', 'revenue', 'mrr.amount'),
    };
  });
}

function riskLevel(raw: unknown, score: number | null): RiskLevel {
  const level = str(raw, 'level', 'severity', 'risk', 'riskLevel').toUpperCase();
  if (level === 'HIGH' || level === 'CRITICAL') return 'HIGH';
  if (level === 'MEDIUM') return 'MEDIUM';
  if (level === 'LOW') return 'LOW';
  if (score === null) return 'MEDIUM';
  return score >= 70 ? 'HIGH' : score >= 40 ? 'MEDIUM' : 'LOW';
}

export function readAtRisk(row: unknown): AtRiskTenant {
  const score = num(row, 'score', 'riskScore');
  return {
    tenantId: str(row, 'adminId', 'tenantId', 'tenant.id', 'id'),
    name:
      str(row, 'businessName', 'tenant.businessName', 'tenantName', 'name', 'tenant.name') ||
      'Unnamed tenant',
    industry: str(row, 'industry.name', 'tenant.industry.name', 'industryName', 'businessType'),
    score,
    level: riskLevel(row, score),
    reasons: list(row, 'reasons', 'flags').map((reason) =>
      typeof reason === 'string'
        ? { code: reason, detail: '' }
        : {
            code: str(reason, 'code', 'reason', 'type', 'key'),
            detail: str(reason, 'detail', 'message', 'label', 'description', 'text'),
          },
    ),
  };
}
