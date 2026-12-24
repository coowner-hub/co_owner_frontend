import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import {
  AtRiskReasonCode,
  AtRiskTenant,
  DashboardRange,
  DashboardSummary,
  IndustryRevenue,
  MrrMovement,
  PlanBreakdown,
} from '../models/dashboard.model';
import {
  readAtRisk,
  readIndustryRevenue,
  readMrrMovement,
  readSummary,
  readTenantsByPlan,
} from '../utils/dashboard-read';

/** Platform dashboard (`/super-admin/dashboard`). All endpoints need `DASHBOARD` ≥ `VIEW`. */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/dashboard';

  /** KPI cards, compared with the start of `range`. */
  summary(range: DashboardRange): Observable<DashboardSummary> {
    return this.api.get<unknown>(`${this.base}/summary`, { range }).pipe(map(readSummary));
  }

  /** New, expansion, contraction and churn MRR per calendar month; the current month is partial. */
  mrrMovement(months = 6): Observable<MrrMovement> {
    return this.api
      .get<unknown>(`${this.base}/mrr-movement`, { months })
      .pipe(map(readMrrMovement));
  }

  revenueByIndustry(): Observable<IndustryRevenue[]> {
    return this.api.get<unknown>(`${this.base}/revenue-by-industry`).pipe(map(readIndustryRevenue));
  }

  tenantsByPlan(): Observable<PlanBreakdown[]> {
    return this.api.get<unknown>(`${this.base}/tenants-by-plan`).pipe(map(readTenantsByPlan));
  }

  /** Riskiest first. */
  atRisk(
    params: { page?: number; limit?: number; reason?: AtRiskReasonCode } = {},
  ): Observable<Page<AtRiskTenant>> {
    return this.api
      .getPage<unknown>(`${this.base}/at-risk`, params)
      .pipe(map((page) => ({ ...page, data: page.data.map(readAtRisk) })));
  }
}
