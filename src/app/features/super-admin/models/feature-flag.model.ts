import { AccountStatus } from '../../../core/models/api.model';

/** One cell of the flag matrix. `DEFAULT` = no rule, so the flag's `defaultEnabled` applies. */
export interface FlagCell {
  enabled: boolean;
  source: 'RULE' | 'DEFAULT';
}

export type FlagScope = 'PLAN' | 'INDUSTRY';

export interface FeatureFlag {
  id: string;
  /** Upper-case, fixed once created; the apps check flags by key. */
  key: string;
  name: string;
  description: string | null;
  defaultEnabled: boolean;
  /** 0–100: share of eligible tenants that get the flag. */
  rolloutPercent: number;
  /** `false` = archived: off everywhere (rules and overrides are kept for restore). */
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  overrideCount: number;
  /** Cell per plan id. */
  plans: Record<string, FlagCell>;
  /** Cell per industry id. */
  industries: Record<string, FlagCell>;
}

export interface FlagMatrixColumn {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

/** `GET /super-admin/feature-flags`. */
export interface FlagMatrix {
  plans: FlagMatrixColumn[];
  industries: FlagMatrixColumn[];
  flags: FeatureFlag[];
}

export interface FlagInput {
  key: string;
  name: string;
  description: string | null;
  defaultEnabled: boolean;
  rolloutPercent: number;
}

export type FlagUpdate = Partial<Pick<FlagInput, 'name' | 'description' | 'defaultEnabled'>>;

/** A flag forced on or off for one tenant (all its branches), beating every other rule. */
export interface FlagOverride {
  id: string;
  enabled: boolean;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
  tenant: {
    id: string;
    name: string;
    email: string;
    status: AccountStatus;
    businessName: string | null;
  };
}

export type FlagEvaluationReason =
  | 'ARCHIVED'
  | 'TENANT_OVERRIDE'
  | 'NO_ACTIVE_SUBSCRIPTION'
  | 'PLAN_DISABLED'
  | 'INDUSTRY_DISABLED'
  | 'OUTSIDE_ROLLOUT'
  | 'ENABLED';

/** `GET /super-admin/feature-flags/evaluate?branchId=`: what a branch gets now, and why. */
export interface FlagEvaluation {
  branch: { id: string; name: string };
  tenant: { id: string; businessName: string | null };
  industry: { id: string; code: string; name: string } | null;
  subscription: Record<string, unknown> | null;
  flags: {
    id: string;
    key: string;
    name: string;
    enabled: boolean;
    reason: FlagEvaluationReason;
    overrideReason: string | null;
  }[];
}

export const EVALUATION_REASONS: Record<FlagEvaluationReason, string> = {
  ENABLED: 'On',
  TENANT_OVERRIDE: 'Tenant override',
  ARCHIVED: 'Flag archived',
  NO_ACTIVE_SUBSCRIPTION: 'No active subscription',
  PLAN_DISABLED: 'Off for their plan',
  INDUSTRY_DISABLED: 'Off for their industry',
  OUTSIDE_ROLLOUT: 'Outside the rollout',
};
