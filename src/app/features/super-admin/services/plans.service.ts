import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Page } from '../../../core/models/api.model';
import { AuditLogEntry } from '../models/audit.model';
import {
  Plan,
  PlanInput,
  PlanUpdate,
  TrialSettings,
  TrialSettingsInput,
} from '../models/plan.model';

/** Plans and free-trial settings (`/super-admin/plans`, `/super-admin/trial-settings`). */
@Injectable({ providedIn: 'root' })
export class PlansService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/plans';

  /** Sorted by `sortOrder`, then price. */
  list(includeArchived = false): Observable<Plan[]> {
    return this.api.get<Plan[]>(this.base, { includeArchived: includeArchived || undefined });
  }

  get(planId: string): Observable<Plan> {
    return this.api.get<Plan>(this.path(planId));
  }

  create(body: PlanInput): Observable<Plan> {
    return this.api.post<Plan>(this.base, body);
  }

  /** Price and limit changes apply to new subscriptions only. */
  update(planId: string, body: PlanUpdate): Observable<Plan> {
    return this.api.patch<Plan>(this.path(planId), body);
  }

  /** Only for a plan that never had a subscription (else 409: archive it). */
  delete(planId: string): Observable<{ id: string }> {
    return this.api.delete<{ id: string }>(this.path(planId));
  }

  archive(planId: string): Observable<Plan> {
    return this.api.patch<Plan>(`${this.path(planId)}/archive`);
  }

  restore(planId: string): Observable<Plan> {
    return this.api.patch<Plan>(`${this.path(planId)}/restore`);
  }

  /** Audit entries for plans and trial settings, newest first. */
  history(page = 1, limit = 10): Observable<Page<AuditLogEntry>> {
    return this.api.getPage<AuditLogEntry>(`${this.base}/history`, { page, limit });
  }

  trialSettings(): Observable<TrialSettings> {
    return this.api.get<TrialSettings>('/super-admin/trial-settings');
  }

  /** Applies to trials started from now on. */
  updateTrialSettings(body: TrialSettingsInput): Observable<TrialSettings> {
    return this.api.put<TrialSettings>('/super-admin/trial-settings', body);
  }

  private path(planId: string): string {
    return `${this.base}/${encodeURIComponent(planId)}`;
  }
}
