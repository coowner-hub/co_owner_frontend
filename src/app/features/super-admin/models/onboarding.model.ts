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

/**
 * The four steps the page shows. The API has five stages; a tenant who raised a first bill
 * (FIRST_BILL) counts as Active here, and SET_UP (a service and a staff member) is shown as
 * "Managers & staff added".
 */
export const ONBOARDING_STEPS = ['CREATED', 'LOGGED_IN', 'TEAM_ADDED', 'ACTIVE'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_STEP_STAGES: Record<OnboardingStep, readonly OnboardingStage[]> = {
  CREATED: ['SIGNED_UP'],
  LOGGED_IN: ['LOGGED_IN'],
  TEAM_ADDED: ['SET_UP'],
  ACTIVE: ['FIRST_BILL', 'ACTIVE'],
};

/** Funnel headings (counts of tenants). */
export const ONBOARDING_STEP_LABELS: Record<OnboardingStep, string> = {
  CREATED: 'Created tenants',
  LOGGED_IN: 'Login tenants',
  TEAM_ADDED: 'Managers & staff added',
  ACTIVE: 'Active',
};

/** The same steps, worded for one tenant (list rows and the drawer). */
export const ONBOARDING_STEP_NAMES: Record<OnboardingStep, string> = {
  CREATED: 'Created',
  LOGGED_IN: 'Logged in',
  TEAM_ADDED: 'Managers & staff added',
  ACTIVE: 'Active',
};

export const ONBOARDING_STEP_HINTS: Record<OnboardingStep, string> = {
  CREATED: 'Tenant account created',
  LOGGED_IN: 'Owner signed in and set their own password',
  TEAM_ADDED: 'Added a service and a staff member',
  ACTIVE: 'Raised a first bill or more',
};

/**
 * The API stages of every tenant who has reached a step (it or any later one): the funnel
 * counts are cumulative, so a tenant who is Active also counts as created and logged in.
 */
export function stagesReached(step: OnboardingStep): OnboardingStage[] {
  const first = ONBOARDING_STAGES.indexOf(ONBOARDING_STEP_STAGES[step][0]);
  return ONBOARDING_STAGES.slice(first);
}

export function stepOf(stage: OnboardingStage): OnboardingStep {
  return ONBOARDING_STEPS.find((step) => ONBOARDING_STEP_STAGES[step].includes(stage)) ?? 'CREATED';
}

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
  stage?: OnboardingStage;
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
