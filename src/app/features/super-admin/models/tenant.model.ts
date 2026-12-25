import { AccountStatus } from '../../../core/models/api.model';

export type SubscriptionState = 'PAID' | 'TRIAL' | 'PAST_DUE' | 'PENDING_PAYMENT' | 'EXPIRED';

/** A tenant (the business owner's admin account) in `GET /super-admin/tenants`. */
export interface TenantRow {
  /** Tenant (admin user) ID. */
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: AccountStatus;
  statusReason: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  businessName: string | null;
  /** Industry code. */
  businessType: string | null;
  industry: { id: string; code: string; name: string } | null;
  city: string | null;
  state: string | null;
  branchCount: number;
  activeBranchCount: number;
  subscriptionState: SubscriptionState;
  /** Branches whose paid period ended unpaid (in grace). */
  pastDueBranches: number;
  plans: { code: string; name: string }[];
  /** Decimal string; yearly plans count as price / 12. */
  mrr: string;
  trialEndsAt: string | null;
  pendingPayments: number;
}

/** `GET /super-admin/tenants/cities`: a city that has tenants, most tenants first. */
export interface TenantCity {
  city: string;
  state: string | null;
  tenantCount: number;
}

export interface TenantListQuery {
  /** Owner name, business name, email or phone. */
  search?: string;
  status?: 'ACTIVE' | 'SUSPENDED' | '';
  industry?: string;
  planCode?: string;
  subscription?: SubscriptionState | '';
  city?: string;
  createdFrom?: string;
  createdTo?: string;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'name' | 'businessName' | 'lastActiveAt';
  sortOrder?: 'ASC' | 'DESC';
}

export const SUBSCRIPTION_STATE_LABELS: Record<SubscriptionState, string> = {
  PAID: 'Paid',
  TRIAL: 'Trial',
  PENDING_PAYMENT: 'Payment pending',
  PAST_DUE: 'Past due',
  EXPIRED: 'Expired',
};

/** `GET /super-admin/tenants/summary`: counts for the list tabs. */
export interface TenantSummary {
  total: number;
  active: number;
  suspended: number;
  paid: number;
  trial: number;
  pendingPayment: number;
  pastDue: number;
  expired: number;
}

export interface PlanRef {
  id: string;
  code: string;
  name: string;
}

export type BillingCycle = 'MONTHLY' | 'YEARLY';
export type BranchStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type SubscriptionStatus =
  'PENDING' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
export type ChangeType =
  'NEW' | 'TRIAL_CONVERSION' | 'UPGRADE' | 'DOWNGRADE' | 'CYCLE_CHANGE' | 'RENEWAL';

export const BRANCH_STATUS_LABELS: Record<BranchStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  SUSPENDED: 'Suspended',
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  PENDING: 'Payment pending',
  TRIAL: 'Trial',
  ACTIVE: 'Active',
  PAST_DUE: 'Past due',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  SUSPENDED: 'Suspended',
};

export const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  NEW: 'New subscription',
  TRIAL_CONVERSION: 'Trial to paid',
  UPGRADE: 'Upgrade',
  DOWNGRADE: 'Downgrade',
  CYCLE_CHANGE: 'Billing cycle change',
  RENEWAL: 'Renewal',
};

/** One subscription period of a branch (subscriptions are per branch, not per tenant). */
export interface BranchSubscription {
  id: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle | 'TRIAL';
  changeType: ChangeType;
  pricePaid: string;
  startsAt: string;
  endsAt: string;
  /** Cancelled, but keeps access until `endsAt`. */
  cancelAtPeriodEnd: boolean;
  /** PAST_DUE only: the branch keeps working until this time. */
  graceEndsAt: string | null;
  plan: PlanRef;
  /** A downgrade or cycle switch waiting for the period end. */
  scheduledPlan: PlanRef | null;
  scheduledBillingCycle: BillingCycle | null;
  payments: Record<string, unknown>[];
}

/** A branch with its subscription periods, as the tenant detail lists it. */
export interface BranchCard {
  id: string;
  name: string;
  code: string;
  city: string | null;
  status: BranchStatus;
  manager: { id?: string; name?: string; email?: string; phone?: string | null } | null;
  employeeCount: number;
  subscription: {
    /** The period running now. */
    current: BranchSubscription | null;
    /** Already paid, starts when `current` ends. */
    upcoming: BranchSubscription | null;
    /** Waiting for a payment to be verified. */
    pending: BranchSubscription | null;
    /** Ended unpaid; the branch is in its grace days. */
    pastDue: BranchSubscription | null;
    mrr: string;
  };
}

/** The owner's business profile (`TenantDetail.profile`). The API doesn't fix its shape. */
export interface TenantProfile {
  businessName?: string | null;
  businessType?: string | null;
  gstin?: string | null;
  panNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  notes?: string | null;
  [key: string]: unknown;
}

/** `GET /super-admin/tenants/{adminId}`. */
export interface TenantDetail {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: AccountStatus;
  statusReason?: string | null;
  mustChangePassword?: boolean;
  lastLoginAt?: string | null;
  lastActiveAt?: string | null;
  createdAt?: string;
  businessName: string | null;
  businessType: string | null;
  industry?: { id: string; code: string; name: string } | null;
  profile: TenantProfile | null;
  createdBy: { id?: string; name?: string } | null;
  featureOverrides: Record<string, unknown>[];
  noteCount: number;
  /** Each tenant gets one free trial. */
  trialUsed: boolean;
  totals: {
    branches: number;
    activeBranches: number;
    mrr: string;
    lifetimePaid: string;
    pendingPayments: number;
  };
  branches: BranchCard[];
}

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type PaymentMethod =
  'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'RAZORPAY' | 'STRIPE' | 'OTHER';

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  SUCCESS: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  PARTIALLY_REFUNDED: 'Partly refunded',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  RAZORPAY: 'Razorpay',
  STRIPE: 'Stripe',
  OTHER: 'Other',
};

/** A payment in `GET /super-admin/tenants/{adminId}/payments`. */
export interface TenantPayment {
  id: string;
  /** Total charged, tax included. */
  amount: string;
  taxAmount?: string;
  refundedAmount?: string;
  netAmount?: string;
  currency?: string;
  method: string;
  status: PaymentStatus;
  referenceNo: string | null;
  invoiceNumber: string | null;
  invoiceId?: string | null;
  paidAt: string | null;
  createdAt: string;
  subscription?: {
    plan?: { name?: string } | null;
    billingCycle?: string;
    [key: string]: unknown;
  } | null;
  branch?: { id?: string; name?: string; [key: string]: unknown } | null;
}

/** An internal note about a tenant; only platform staff see them. */
export interface TenantNote {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; platformRole: string | null } | null;
}

/** How a new branch starts: the free trial, or a plan (paid now, pending, or free). */
export interface BranchSubscriptionInput {
  startTrial?: boolean;
  planCode?: string;
  billingCycle?: BillingCycle;
  paymentStatus?: 'PENDING' | 'SUCCESS';
  paymentMethod?: PaymentMethod;
  referenceNo?: string | null;
}

export interface BranchFields {
  branchName: string;
  branchCode: string;
  addressLine?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  branchPhone?: string;
  branchGstin?: string;
}

/** `POST /super-admin/tenants`: the owner, their business and the first branch. */
export interface CreateTenantRequest extends BranchFields, BranchSubscriptionInput {
  name: string;
  email: string;
  phone: string;
  initialPassword: string;
  /** Industry code. */
  businessType: string;
  businessName: string;
  gstin?: string;
}

export type CreateBranchRequest = BranchFields & BranchSubscriptionInput;

export interface UpdateTenantRequest {
  name?: string;
  email?: string;
  phone?: string | null;
  businessType?: string;
  businessName?: string;
  gstin?: string | null;
  panNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  notes?: string | null;
}

export interface UpdateBranchRequest {
  branchName?: string;
  branchCode?: string;
  addressLine?: string | null;
  area?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  branchPhone?: string | null;
  email?: string | null;
  branchGstin?: string | null;
}

/** `GET .../subscription/quote`: what a plan change would cost and when it would apply. */
export interface PlanQuote {
  changeType: ChangeType;
  applyAt: 'NOW' | 'PERIOD_END';
  defaultApplyAt: 'NOW' | 'PERIOD_END';
  current: Record<string, unknown> | null;
  newPlan: { code?: string; name?: string; [key: string]: unknown };
  billingCycle: BillingCycle;
  price: string;
  /** Unused part of the current paid period, taken off the price. */
  prorationCredit: string;
  amountDue: string;
  tax: {
    type: 'CGST_SGST' | 'IGST' | null;
    rate: string;
    cgst: string;
    sgst: string;
    igst: string;
    amount: string;
  } | null;
  totalDue: string;
  pastDue: Record<string, unknown> | null;
  startsAt: string;
  endsAt: string;
  note?: string;
}

export interface ChangePlanRequest {
  planCode: string;
  billingCycle: BillingCycle;
  applyAt?: 'NOW' | 'PERIOD_END';
  paymentStatus?: 'PENDING' | 'SUCCESS';
  paymentMethod?: PaymentMethod;
  referenceNo?: string | null;
}

export interface RenewRequest {
  paymentStatus?: 'PENDING' | 'SUCCESS';
  paymentMethod?: PaymentMethod;
  referenceNo?: string | null;
}

/** `POST /super-admin/tenants/{adminId}/impersonate`: a 15-minute read-only owner token. */
export interface ImpersonationStart {
  accessToken: string;
  sessionId: string;
  expiresAt: string;
}

/** A view-as-tenant session (`GET /super-admin/tenants/{adminId}/impersonations`). */
export interface ImpersonationSession {
  id: string;
  staff: string;
  reason: string;
  startedAt: string | null;
  expiresAt: string | null;
  endedAt: string | null;
  /** Not ended and not expired yet. */
  active: boolean;
}
