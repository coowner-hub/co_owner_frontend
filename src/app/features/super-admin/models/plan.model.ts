/**
 * A subscription plan from `/super-admin/plans`.
 * Money fields arrive as decimal strings ("20000.00"). A `null` limit means unlimited.
 */
export interface Plan {
  id: string;
  name: string;
  /** Upper-case, fixed once the plan is created. */
  code: string;
  description: string | null;
  monthlyPrice: string;
  /** `null` = yearly billing isn't offered. */
  yearlyPrice: string | null;
  currency: string;
  maxStaffSeats: number | null;
  maxBillsPerMonth: number | null;
  maxMessagesPerMonth: number | null;
  storageLimitMb: number | null;
  /** Bullet points for the plan card. */
  highlights: string[];
  /** Feature key → included. */
  features: Record<string, boolean> | null;
  isPopular: boolean;
  sortOrder: number;
  /** `false` = archived. */
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Branches and tenants on this plan now (ACTIVE or TRIAL). */
  usage: { branches: number; tenants: number };
  /** The free trial currently runs on this plan. */
  isTrialPlan: boolean;
}

/** Body for creating a plan; editing takes the same fields except `code`. */
export interface PlanInput {
  code: string;
  name: string;
  description: string | null;
  monthlyPrice: number;
  yearlyPrice: number | null;
  maxStaffSeats: number | null;
  maxBillsPerMonth: number | null;
  maxMessagesPerMonth: number | null;
  storageLimitMb: number | null;
  highlights: string[];
  features: Record<string, boolean>;
  isPopular: boolean;
  sortOrder: number;
}

export type PlanUpdate = Partial<Omit<PlanInput, 'code'>>;

export interface TrialSettings {
  isEnabled: boolean;
  /** 1 to 90. */
  trialDays: number;
  planId: string | null;
  plan: { id: string; name: string; code: string; isActive: boolean } | null;
  updatedAt: string;
}

export interface TrialSettingsInput {
  isEnabled: boolean;
  trialDays: number;
  planId: string | null;
}
