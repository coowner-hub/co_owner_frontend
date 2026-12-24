import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import { at, bool, counts, isObject, list, num, str } from '../../../shared/utils/read';
import {
  NudgeRequest,
  ONBOARDING_STAGES,
  OnboardingQuery,
  OnboardingRange,
  OnboardingRow,
  OnboardingStage,
  OnboardingSummary,
} from '../models/onboarding.model';

export type OnboardingPage = Page<OnboardingRow> & {
  /** `meta.columns`: how many tenants are in each stage, plus STUCK. */
  columns: Record<string, number>;
};

function stageOf(value: string): OnboardingStage {
  return (ONBOARDING_STAGES as readonly string[]).includes(value)
    ? (value as OnboardingStage)
    : 'SIGNED_UP';
}

export function readOnboardingRow(raw: unknown): OnboardingRow {
  const tenant = at(raw, 'tenant', 'admin') ?? {};
  const nudge = at(raw, 'lastNudge');
  return {
    tenantId: str(tenant, 'id', 'adminId') || str(raw, 'adminId', 'tenantId'),
    // `tenant` is untyped in the spec, and the business details may sit on a nested profile
    // (as on the tenant detail). Fall back to the owner's name only when there's no business.
    name:
      str(
        tenant,
        'businessName',
        'profile.businessName',
        'adminProfile.businessName',
        'business.name',
        'business.businessName',
      ) ||
      str(raw, 'businessName') ||
      str(tenant, 'name') ||
      'Unnamed tenant',
    owner: str(tenant, 'name', 'ownerName', 'owner.name'),
    phone: str(tenant, 'phone', 'mobile', 'owner.phone'),
    email: str(tenant, 'email', 'owner.email'),
    industry: str(
      tenant,
      'industry.name',
      'industryName',
      'profile.industry.name',
      'profile.businessType',
      'adminProfile.businessType',
      'business.industry.name',
      'businessType',
    ),
    city: str(tenant, 'city', 'address.city', 'profile.city', 'adminProfile.city', 'business.city'),
    stage: stageOf(str(raw, 'stage')),
    stuck: bool(raw, 'stuck') ?? false,
    daysSinceSignup: num(raw, 'daysSinceSignup'),
    nextStep: str(raw, 'nextStep'),
    checklist: {
      loggedIn: bool(raw, 'checklist.loggedIn'),
      servicesAdded: num(raw, 'checklist.servicesAdded'),
      staffAdded: num(raw, 'checklist.staffAdded'),
      branches: num(raw, 'checklist.branches'),
      firstBillAt: str(raw, 'checklist.firstBillAt') || null,
      bills: num(raw, 'checklist.bills'),
      billsLast7Days: num(raw, 'checklist.billsLast7Days'),
    },
    daysToFirstBill: num(raw, 'daysToFirstBill'),
    lastNudge: isObject(nudge)
      ? {
          at: str(nudge, 'at', 'createdAt', 'sentAt'),
          channel: str(nudge, 'channel'),
          by: str(nudge, 'by.name', 'actor.name', 'staff.name', 'byName', 'sentBy'),
        }
      : null,
  };
}

export function readOnboardingSummary(data: unknown): OnboardingSummary {
  const signedUp = num(data, 'signedUp', 'total', 'tenants', 'signups', 'funnel.SIGNED_UP');
  const active = num(data, 'active', 'activated', 'funnel.ACTIVE');
  let activationRate = num(data, 'activationRate', 'activation.rate', 'activation.percent');
  if (signedUp && active !== null) activationRate = Math.round((active / signedUp) * 1000) / 10;
  else if (activationRate !== null && activationRate <= 1)
    activationRate = Math.round(activationRate * 1000) / 10;

  const funnel: Partial<Record<OnboardingStage, number>> = {};
  const fromList = list(data, 'funnel', 'stages');
  if (fromList.length) {
    for (const row of fromList) {
      const stage = str(row, 'stage', 'key', 'name');
      const count = num(row, 'count', 'tenants', 'total');
      if ((ONBOARDING_STAGES as readonly string[]).includes(stage) && count !== null) {
        funnel[stage as OnboardingStage] = count;
      }
    }
  } else {
    const map = { ...counts(data, 'funnel'), ...counts(data, 'stages') };
    for (const stage of ONBOARDING_STAGES) if (map[stage] !== undefined) funnel[stage] = map[stage];
  }

  return {
    signedUp,
    activationRate,
    daysToFirstBill: num(
      data,
      'avgDaysToFirstBill',
      'averageDaysToFirstBill',
      'timeToFirstBill.averageDays',
      'timeToFirstBill.avgDays',
      'timeToFirstBill.days',
      'timeToFirstBill',
      'timeToFirstBillDays',
      'medianDaysToFirstBill',
    ),
    stuck: num(data, 'stuck', 'stuckCount', 'stuck.count'),
    funnel,
  };
}

/** Onboarding funnel and pipeline (`/super-admin/onboarding`), under the `TENANTS` permission. */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/onboarding';

  summary(range: OnboardingRange, industry = ''): Observable<OnboardingSummary> {
    return this.api
      .get<unknown>(`${this.base}/summary`, { range, industry })
      .pipe(map(readOnboardingSummary));
  }

  /** Stuck tenants come first. */
  pipeline(query: OnboardingQuery): Observable<OnboardingPage> {
    return this.api.getPage<unknown>(`${this.base}/pipeline`, { ...query }).pipe(
      map((page) => ({
        data: page.data.map(readOnboardingRow),
        meta: page.meta,
        columns: counts(page.meta, 'columns'),
      })),
    );
  }

  /**
   * E-mails and/or WhatsApps the owner about their next step. 409 if they're already active
   * or were nudged in the last 24 hours (send `force: true` to send anyway).
   */
  nudge(adminId: string, body: NudgeRequest = {}): Observable<unknown> {
    return this.api.post<unknown>(`${this.base}/${encodeURIComponent(adminId)}/nudge`, body);
  }
}
