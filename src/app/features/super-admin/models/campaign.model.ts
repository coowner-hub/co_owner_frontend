/**
 * Campaign approvals, tenant health and message costs (`/super-admin/messaging/...`).
 * Most of these responses are only "object" in the spec, so `utils/campaign-read.ts`
 * normalises them into the shapes below.
 */

export const CAMPAIGN_STATUSES = [
  'PENDING_REVIEW',
  'AWAITING_PAYMENT',
  'SCHEDULED',
  'SENDING',
  'SENT',
  'REJECTED',
  'CANCELLED',
  'FAILED',
  'DRAFT',
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  PENDING_REVIEW: 'Waiting for review',
  AWAITING_PAYMENT: 'Awaiting payment',
  SCHEDULED: 'Scheduled',
  SENDING: 'Sending',
  SENT: 'Sent',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
  DRAFT: 'Draft',
};

export const CAMPAIGN_STATUS_TONES: Record<CampaignStatus, string> = {
  PENDING_REVIEW: 'warning',
  AWAITING_PAYMENT: 'info',
  SCHEDULED: 'info',
  SENDING: 'info',
  SENT: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
  FAILED: 'danger',
  DRAFT: 'neutral',
};

/** A tenant's WhatsApp quality over the last 30 days. */
export type Quality = 'GREEN' | 'MEDIUM' | 'LOW';
export const QUALITIES: Quality[] = ['GREEN', 'MEDIUM', 'LOW'];
export const QUALITY_LABELS: Record<Quality, string> = {
  GREEN: 'Green',
  MEDIUM: 'Medium',
  LOW: 'Low',
};
export const QUALITY_TONES: Record<Quality, string> = {
  GREEN: 'success',
  MEDIUM: 'warning',
  LOW: 'danger',
};

/**
 * The window for the header cards, tenant health and costs. The spec only documents these
 * values in its text ("today (default), yesterday, 7d, 30d").
 */
export type MessagingRange = 'today' | 'yesterday' | '7d' | '30d';
export const MESSAGING_RANGES: { value: MessagingRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

/**
 * The window sent to the overview, tenant health and costs: a preset `range`, or custom
 * `from` / `to` (ISO date-times; the API counts India days).
 */
export interface MessagingPeriod {
  range?: MessagingRange;
  from?: string;
  to?: string;
}

/**
 * Tenant health sorts. The spec gives no values: an empty value (the API's default, worst
 * tenants first) sends nothing, and the others are a best guess; fix them here if one is refused.
 */
export const HEALTH_SORTS: { value: string; label: string }[] = [
  { value: '', label: 'Needs attention first' },
  { value: 'failed', label: 'Most failed' },
  { value: 'sent', label: 'Most sent' },
  { value: 'optOuts', label: 'Most opt-outs' },
  { value: 'name', label: 'Tenant name' },
];

/**
 * "Submitted" filter on the review queue. The spec gives no values, so these are a best
 * guess; leaving it empty (any time) sends nothing.
 */
export const SUBMITTED_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

/** `/messaging/overview`: the four header cards. */
export interface MessagingOverview {
  sent: number | null;
  /** Change against the previous window of the same length, in percent. */
  sentChange: number | null;
  deliveryRate: number | null;
  deliveryTarget: number | null;
  failed: number | null;
  failureRate: number | null;
  failedReasons: number;
  waiting: number | null;
  passedAllChecks: number | null;
}

export interface CampaignCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string | null;
}

/** A row of the review queue (`GET /messaging/campaigns`). */
export interface CampaignRow {
  id: string;
  name: string;
  status: CampaignStatus | string;
  tenantId: string;
  tenantName: string;
  quality: Quality | null;
  audience: string;
  messages: number | null;
  submittedAt: string | null;
  /** Checks that failed; `null` when the API sent no checks. */
  issues: number | null;
}

export interface CampaignPrice {
  pricePerMessage: number | null;
  grossAmount: number | null;
  creditApplied: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
}

/** The review page (`GET /messaging/campaigns/{id}`). */
export interface CampaignDetail extends CampaignRow {
  branchName: string;
  offer: string;
  sendAt: string | null;
  estimatedCost: number | null;
  price: CampaignPrice;
  preview: { header: string; body: string; footer: string };
  checks: CampaignCheck[];
  payment: { status: string; method: string; linkUrl: string; paidAt: string | null };
  review: { reason: string; note: string; reviewedBy: string; reviewedAt: string | null };
  tenantStats: {
    deliveryRate: number | null;
    optOutRate: number | null;
    approved: number | null;
    rejected: number | null;
  };
  nextCampaignId: string | null;
}

export interface RejectReason {
  key: string;
  label: string;
}

export interface CampaignQuery {
  page?: number;
  limit?: number;
  status?: CampaignStatus | 'ALL' | '';
  search?: string;
  industry?: string;
  quality?: Quality | '';
  checks?: 'ALL_PASSED' | 'HAS_ISSUES' | '';
  submitted?: string;
  adminId?: string;
  sort?: string;
}

/** Counts that come back in `meta` next to the queue. */
export interface CampaignQueueMeta {
  needsReview: number | null;
  passedAllChecks: number | null;
}

export type MarketingStatus = 'ACTIVE' | 'PAUSED';
export type ApprovalMode = 'EVERY_CAMPAIGN' | 'AUTO_IF_CHECKS_PASS';
export const APPROVAL_MODE_LABELS: Record<ApprovalMode, string> = {
  EVERY_CAMPAIGN: 'Every campaign',
  AUTO_IF_CHECKS_PASS: 'Automatic if all checks pass',
};

/** A row of "Numbers by tenant" (`GET /messaging/tenant-health`). */
export interface TenantHealthRow {
  tenantId: string;
  tenantName: string;
  quality: Quality | null;
  sent: number;
  delivered: number;
  deliveryRate: number | null;
  failed: number;
  optOuts: number;
  optOutRate: number | null;
  marketing: MarketingStatus;
  dailyLimit: number | null;
  approvalMode: ApprovalMode | null;
}

/** The side panel (`GET /messaging/tenant-health/{adminId}`). */
export interface TenantHealthDetail {
  tenantId: string;
  tenantName: string;
  ownerEmail: string;
  marketing: MarketingStatus;
  pauseReason: string;
  dailyLimit: number | null;
  /** True when the tenant has its own limit rather than the platform default. */
  customLimit: boolean | null;
  approvalMode: ApprovalMode | null;
  creditBalance: number | null;
  failureReasons: { label: string; count: number }[];
}

export interface TenantHealthQuery extends MessagingPeriod {
  page?: number;
  limit?: number;
  search?: string;
  industry?: string;
  quality?: Quality | '';
  marketing?: MarketingStatus | '';
  sort?: string;
}

export interface TenantHealthUpdate {
  marketingStatus?: MarketingStatus;
  reason?: string;
  dailyLimit?: number | null;
  approvalMode?: ApprovalMode;
}

/** A row of "Cost by tenant" (`GET /messaging/costs`). */
export interface CostRow {
  tenantId: string;
  tenantName: string;
  messages: number;
  cost: number | null;
  /** Percent of the total cost. */
  share: number | null;
  billedToTenant: number | null;
}

/** `meta.totals` next to the cost list. */
export interface CostTotals {
  cost: number | null;
  messages: number | null;
  messagesChange: number | null;
  costPerMessage: number | null;
  billedToTenants: number | null;
  /** System messages not linked to a tenant. */
  systemMessages: number | null;
  systemCost: number | null;
}

export interface CostQuery extends MessagingPeriod {
  page?: number;
  limit?: number;
  search?: string;
  industry?: string;
  sort?: string;
}

/**
 * Cost list sorts. The spec gives no values: an empty value (the API's default, highest
 * cost first) sends nothing, the others are a best guess.
 */
export const COST_SORTS: { value: string; label: string }[] = [
  { value: '', label: 'Highest cost' },
  { value: 'messages', label: 'Most messages' },
  { value: 'name', label: 'Tenant name' },
];
