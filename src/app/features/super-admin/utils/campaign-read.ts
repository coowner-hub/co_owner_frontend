import { at, bool, isObject, list, num, ref, str } from '../../../shared/utils/read';
import {
  ApprovalMode,
  CampaignCheck,
  CampaignDetail,
  CampaignQueueMeta,
  CampaignRow,
  CostRow,
  CostTotals,
  MarketingStatus,
  MessagingOverview,
  Quality,
  TenantHealthDetail,
  TenantHealthRow,
} from '../models/campaign.model';
import { rate } from './messaging-read';

/** A percentage from the API, which may send a fraction (0.978) or a percent (97.8). */
export function percent(value: number | null): number | null {
  return rate(0, 0, value);
}

function quality(raw: unknown, ...paths: string[]): Quality | null {
  const value = str(raw, ...paths).toUpperCase();
  if (value === 'HIGH') return 'GREEN';
  return value === 'GREEN' || value === 'MEDIUM' || value === 'LOW' ? value : null;
}

function marketing(raw: unknown, ...paths: string[]): MarketingStatus {
  return str(raw, ...paths).toUpperCase() === 'PAUSED' ? 'PAUSED' : 'ACTIVE';
}

function approvalMode(raw: unknown, ...paths: string[]): ApprovalMode | null {
  const value = str(raw, ...paths).toUpperCase();
  return value === 'EVERY_CAMPAIGN' || value === 'AUTO_IF_CHECKS_PASS' ? value : null;
}

/** `{ id, name }` of the tenant a row belongs to. */
function tenantOf(raw: unknown): { id: string; name: string } {
  const tenant = ref(at(raw, 'tenant', 'admin'));
  return {
    id: tenant?.id || str(raw, 'adminId', 'tenantId'),
    name:
      str(raw, 'tenant.businessName', 'admin.businessName', 'businessName', 'tenantName') ||
      tenant?.name ||
      'Unknown tenant',
  };
}

export function readOverview(data: unknown): MessagingOverview {
  const sent = num(data, 'sent.count', 'sent.total', 'sent.value', 'sent');
  const failed = num(data, 'failed.count', 'failed.total', 'failed.value', 'failed');
  const delivered = num(data, 'delivered.count', 'delivered.total');
  return {
    sent,
    sentChange: num(data, 'sent.changePercent', 'sent.change', 'sentChangePercent'),
    deliveryRate:
      percent(num(data, 'delivered.rate', 'delivered.percent', 'deliveryRate')) ??
      (delivered !== null && sent ? rate(delivered, sent, null) : null),
    deliveryTarget: percent(num(data, 'delivered.target', 'deliveryTarget')),
    failed,
    failureRate:
      percent(num(data, 'failed.rate', 'failed.percent', 'failureRate')) ??
      (failed !== null && sent ? rate(failed, sent, null) : null),
    failedReasons: list(data, 'failed.byReason', 'failed.reasons', 'failureReasons').length,
    waiting: num(
      data,
      'waitingForApproval.count',
      'waitingForApproval',
      'waiting.count',
      'waiting',
      'pendingReview',
    ),
    passedAllChecks: num(
      data,
      'waitingForApproval.passedAllChecks',
      'waiting.passedAllChecks',
      'passedAllChecks',
    ),
  };
}

export function readChecks(raw: unknown): CampaignCheck[] {
  return list(raw, 'checks', 'checks.items').map((c) => ({
    key: str(c, 'key', 'code'),
    label: str(c, 'label', 'name', 'key'),
    passed: bool(c, 'passed', 'ok') ?? false,
    detail: str(c, 'detail', 'message') || null,
  }));
}

/** Failed checks: counted from the list, or the API's own count when it sends a summary. */
function issuesOf(raw: unknown): number | null {
  const checks = at(raw, 'checks');
  if (Array.isArray(checks)) return checks.filter((c) => bool(c, 'passed', 'ok') === false).length;
  const failedCount = num(raw, 'checks.failed', 'checks.issues', 'issues', 'failedChecks');
  if (failedCount !== null) return failedCount;
  const allPassed = bool(raw, 'checks.allPassed', 'allChecksPassed', 'passedAllChecks');
  return allPassed === null ? null : allPassed ? 0 : 1;
}

export function readCampaignRow(raw: unknown): CampaignRow {
  const tenant = tenantOf(raw);
  return {
    id: str(raw, 'id', 'campaignId'),
    name: str(raw, 'name', 'title') || 'Untitled campaign',
    status: str(raw, 'status').toUpperCase() || 'PENDING_REVIEW',
    tenantId: tenant.id,
    tenantName: tenant.name,
    quality: quality(raw, 'quality', 'tenantQuality', 'tenant.quality'),
    audience: str(raw, 'audience.label', 'audienceLabel', 'audience'),
    messages: num(raw, 'recipientCount', 'messages', 'messageCount', 'audience.count'),
    submittedAt: str(raw, 'submittedAt', 'review.submittedAt', 'createdAt') || null,
    issues: issuesOf(raw),
  };
}

export function readCampaignDetail(raw: unknown): CampaignDetail {
  const row = readCampaignRow(raw);
  return {
    ...row,
    branchName: ref(at(raw, 'branch'))?.name ?? '',
    offer: str(raw, 'offer'),
    sendAt: str(raw, 'sendAt', 'scheduledAt') || null,
    estimatedCost: num(raw, 'estimatedCost', 'estimatedCost.total', 'price.totalAmount'),
    price: {
      pricePerMessage: num(raw, 'price.pricePerMessage'),
      grossAmount: num(raw, 'price.grossAmount'),
      creditApplied: num(raw, 'price.creditApplied'),
      taxAmount: num(raw, 'price.taxAmount'),
      totalAmount: num(raw, 'price.totalAmount'),
    },
    preview: {
      header: str(raw, 'preview.header') || row.tenantName,
      body: str(raw, 'preview.body', 'messageText'),
      footer: str(raw, 'preview.footer', 'footerText'),
    },
    checks: readChecks(raw),
    payment: {
      status: str(raw, 'payment.status'),
      method: str(raw, 'payment.method'),
      linkUrl: str(raw, 'payment.linkUrl'),
      paidAt: str(raw, 'payment.paidAt') || null,
    },
    review: {
      reason: str(raw, 'review.reasonLabel', 'review.reason', 'rejectReason'),
      note: str(raw, 'review.note', 'rejectNote'),
      reviewedBy: str(raw, 'review.reviewedBy.name', 'review.reviewedBy', 'review.by.name'),
      reviewedAt: str(raw, 'review.reviewedAt', 'review.at') || null,
    },
    tenantStats: {
      deliveryRate: percent(num(raw, 'tenantStats.deliveryRate', 'tenantStats.delivered')),
      optOutRate: percent(num(raw, 'tenantStats.optOutRate', 'tenantStats.optOuts')),
      approved: num(
        raw,
        'tenantStats.pastCampaigns.approved',
        'tenantStats.approved',
        'tenantStats.campaignsApproved',
      ),
      rejected: num(
        raw,
        'tenantStats.pastCampaigns.rejected',
        'tenantStats.rejected',
        'tenantStats.campaignsRejected',
      ),
    },
    nextCampaignId: str(raw, 'nextCampaignId', 'next.id') || null,
  };
}

export function readQueueMeta(meta: unknown): CampaignQueueMeta {
  return {
    needsReview: num(meta, 'needsReview', 'needsReview.count'),
    passedAllChecks: num(meta, 'passedAllChecks', 'passedAllChecks.count'),
  };
}

export function readHealthRow(raw: unknown): TenantHealthRow {
  const tenant = tenantOf(raw);
  const sent = num(raw, 'sent', 'total') ?? 0;
  const delivered = num(raw, 'delivered') ?? 0;
  const optOuts = num(raw, 'optOuts', 'optOut') ?? 0;
  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    quality: quality(raw, 'quality'),
    sent,
    delivered,
    deliveryRate: rate(delivered, sent, num(raw, 'deliveryRate')),
    failed: num(raw, 'failed') ?? 0,
    optOuts,
    optOutRate: rate(optOuts, sent, num(raw, 'optOutRate')),
    marketing: marketing(raw, 'marketing', 'marketingStatus'),
    dailyLimit: num(raw, 'dailyLimit'),
    approvalMode: approvalMode(raw, 'approvalMode'),
  };
}

export function readHealthDetail(raw: unknown): TenantHealthDetail {
  const tenant = tenantOf(raw);
  const m = isObject(at(raw, 'marketing')) ? at(raw, 'marketing') : raw;
  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    ownerEmail: str(raw, 'tenant.email', 'admin.email', 'owner.email', 'email'),
    marketing: marketing(m, 'status', 'marketingStatus'),
    pauseReason: str(m, 'pauseReason', 'reason', 'pausedReason'),
    dailyLimit: num(m, 'dailyLimit', 'dailyLimit.effective'),
    customLimit: bool(m, 'isCustomLimit', 'customLimit', 'dailyLimitCustom'),
    approvalMode: approvalMode(m, 'approvalMode'),
    creditBalance: num(m, 'creditBalance', 'credit'),
    failureReasons: list(raw, 'failureReasons', 'failed.byReason', 'whyFailed')
      .map((r) => ({
        label: str(r, 'label', 'reason', 'name'),
        count: num(r, 'count', 'total') ?? 0,
      }))
      .filter((r) => r.label),
  };
}

export function readCostRow(raw: unknown): CostRow {
  const tenant = tenantOf(raw);
  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    messages: num(raw, 'messages', 'messagesSent', 'sent', 'total') ?? 0,
    cost: num(raw, 'cost', 'cost.total', 'amount'),
    share: percent(num(raw, 'share', 'sharePercent')),
    billedToTenant: num(raw, 'billedToTenant', 'billed'),
  };
}

export function readCostTotals(meta: unknown): CostTotals {
  const t = at(meta, 'totals') ?? meta;
  return {
    cost: num(t, 'cost', 'cost.total'),
    messages: num(t, 'messages.count', 'messages.total', 'messages'),
    messagesChange: num(t, 'messages.changePercent', 'messagesChangePercent', 'change'),
    costPerMessage: num(t, 'costPerMessage'),
    billedToTenants: num(t, 'billedToTenants', 'billed'),
    systemMessages: num(t, 'systemMessages.count', 'systemMessages', 'unlinked.messages'),
    systemCost: num(t, 'systemMessages.cost', 'systemCost', 'unlinked.cost'),
  };
}
