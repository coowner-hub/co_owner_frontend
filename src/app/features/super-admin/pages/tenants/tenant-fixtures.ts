/** Sample API data for the tenant page specs. Not used by the app itself. */
import { Plan } from '../../models/plan.model';
import { BranchCard, BranchSubscription, TenantDetail, TenantRow } from '../../models/tenant.model';

export const META = {
  page: 1,
  limit: 20,
  totalRecords: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

export function tenantRow(overrides: Partial<TenantRow> = {}): TenantRow {
  return {
    id: 'adm_1',
    name: 'Asha Rao',
    email: 'asha@glow.in',
    phone: '9876543210',
    status: 'ACTIVE',
    statusReason: null,
    mustChangePassword: false,
    lastLoginAt: null,
    lastActiveAt: null,
    createdAt: '2026-01-10T10:00:00Z',
    businessName: 'Glow Studio',
    businessType: 'SALON',
    industry: { id: 'ind_1', code: 'SALON', name: 'Salon' },
    city: 'Pune',
    state: 'Maharashtra',
    branchCount: 1,
    activeBranchCount: 1,
    subscriptionState: 'PAID',
    pastDueBranches: 0,
    plans: [{ code: 'GROWTH', name: 'Growth' }],
    mrr: '1999.00',
    trialEndsAt: null,
    pendingPayments: 0,
    ...overrides,
  };
}

export function subscription(overrides: Partial<BranchSubscription> = {}): BranchSubscription {
  return {
    id: 'sub_1',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    changeType: 'NEW',
    pricePaid: '1999.00',
    startsAt: '2026-12-01T00:00:00Z',
    endsAt: '2027-01-01T00:00:00Z',
    cancelAtPeriodEnd: false,
    graceEndsAt: null,
    plan: { id: 'pln_2', code: 'GROWTH', name: 'Growth' },
    scheduledPlan: null,
    scheduledBillingCycle: null,
    payments: [],
    ...overrides,
  };
}

export function branchCard(
  overrides: Partial<BranchCard> = {},
  sub: Partial<BranchCard['subscription']> = {},
): BranchCard {
  return {
    id: 'br_1',
    name: 'Main branch',
    code: 'MAIN',
    city: 'Pune',
    status: 'ACTIVE',
    manager: null,
    employeeCount: 3,
    subscription: {
      current: subscription(),
      upcoming: null,
      pending: null,
      pastDue: null,
      mrr: '1999.00',
      ...sub,
    },
    ...overrides,
  };
}

export function tenantDetail(overrides: Partial<TenantDetail> = {}): TenantDetail {
  return {
    id: 'adm_1',
    name: 'Asha Rao',
    email: 'asha@glow.in',
    phone: '9876543210',
    status: 'ACTIVE',
    businessName: 'Glow Studio',
    businessType: 'SALON',
    profile: { gstin: '27ABCDE1234F1Z5', city: 'Pune', state: 'Maharashtra' },
    createdBy: null,
    featureOverrides: [],
    noteCount: 0,
    trialUsed: true,
    totals: {
      branches: 1,
      activeBranches: 1,
      mrr: '1999.00',
      lifetimePaid: '5997.00',
      pendingPayments: 0,
    },
    branches: [branchCard()],
    ...overrides,
  };
}

export function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 'pln_2',
    name: 'Growth',
    code: 'GROWTH',
    description: null,
    monthlyPrice: '1999.00',
    yearlyPrice: '19990.00',
    currency: 'INR',
    maxStaffSeats: 10,
    maxBillsPerMonth: null,
    maxMessagesPerMonth: null,
    storageLimitMb: null,
    highlights: [],
    features: null,
    isPopular: false,
    sortOrder: 1,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    usage: { branches: 1, tenants: 1 },
    isTrialPlan: false,
    ...overrides,
  };
}
