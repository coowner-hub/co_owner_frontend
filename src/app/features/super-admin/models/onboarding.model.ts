export const ONBOARDING_STAGES = [
  'SIGNED_UP',
  'LOGGED_IN',
  'SET_UP',
  'FIRST_BILL',
  'ACTIVE',
] as const;
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number];

export const ONBOARDING_STAGE_LABELS: Record<OnboardingStage, string> = {
  SIGNED_UP: 'Signed up',
  LOGGED_IN: 'Logged in',
  SET_UP: 'Set up',
  FIRST_BILL: 'First bill',
  ACTIVE: 'Active',
};

/** What each stage means, from the API docs. */
export const ONBOARDING_STAGE_HINTS: Record<OnboardingStage, string> = {
  SIGNED_UP: 'Account created',
  LOGGED_IN: 'Owner set their own password',
  SET_UP: 'Added a service and a staff member',
  FIRST_BILL: 'Raised the first bill',
  ACTIVE: '5 bills, one in the last 7 days',
};

export const ONBOARDING_RANGES = ['30d', '90d', '12m', 'all'] as const;
export type OnboardingRange = (typeof ONBOARDING_RANGES)[number];

export const ONBOARDING_RANGE_LABELS: Record<OnboardingRange, string> = {
  '30d': 'Signed up in the last 30 days',
  '90d': 'Signed up in the last 90 days',
  '12m': 'Signed up in the last 12 months',
  all: 'All sign-ups',
};

export type NudgeChannel = 'EMAIL' | 'WHATSAPP' | 'BOTH';

/** `GET /super-admin/onboarding/summary`, normalised (untyped in the spec). */
export interface OnboardingSummary {
  signedUp: number | null;
  /** Percent of sign-ups that reached ACTIVE. */
  activationRate: number | null;
  /** Average days from sign-up to the first bill. */
  daysToFirstBill: number | null;
  stuck: number | null;
  /** Tenants that reached each stage (or sit in it), when the API sends a funnel. */
  funnel: Partial<Record<OnboardingStage, number>>;
}

export interface OnboardingChecklist {
  loggedIn: boolean | null;
  servicesAdded: number | null;
  staffAdded: number | null;
  branches: number | null;
  firstBillAt: string | null;
  bills: number | null;
  billsLast7Days: number | null;
}

/** A card on the pipeline board (`GET /super-admin/onboarding/pipeline`). */
export interface OnboardingRow {
  tenantId: string;
  name: string;
  owner: string;
  phone: string;
  email: string;
  industry: string;
  city: string;
  stage: OnboardingStage;
  stuck: boolean;
  daysSinceSignup: number | null;
  nextStep: string;
  checklist: OnboardingChecklist;
  daysToFirstBill: number | null;
  lastNudge: { at: string; channel: string; by: string } | null;
}

export interface OnboardingQuery {
  range: OnboardingRange;
  industry?: string;
  stage?: OnboardingStage | '';
  stuck?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface NudgeRequest {
  channel?: NudgeChannel;
  note?: string;
  /** Send even if the tenant was nudged in the last 24 hours. */
  force?: boolean;
}
