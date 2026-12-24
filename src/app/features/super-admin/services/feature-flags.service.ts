import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Page } from '../../../core/models/api.model';
import { AuditLogEntry } from '../models/audit.model';
import {
  FeatureFlag,
  FlagEvaluation,
  FlagInput,
  FlagMatrix,
  FlagOverride,
  FlagScope,
  FlagUpdate,
} from '../models/feature-flag.model';

/** Feature flags, their plan/industry matrix, rollouts and tenant overrides (`/super-admin/feature-flags`). */
@Injectable({ providedIn: 'root' })
export class FeatureFlagsService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/feature-flags';

  matrix(includeArchived = false): Observable<FlagMatrix> {
    return this.api.get<FlagMatrix>(this.base, { includeArchived: includeArchived || undefined });
  }

  get(flagId: string): Observable<FeatureFlag> {
    return this.api.get<FeatureFlag>(this.path(flagId));
  }

  create(body: FlagInput): Observable<FeatureFlag> {
    return this.api.post<FeatureFlag>(this.base, body);
  }

  update(flagId: string, body: FlagUpdate): Observable<FeatureFlag> {
    return this.api.patch<FeatureFlag>(this.path(flagId), body);
  }

  /** Sets one matrix cell; `enabled: null` clears it so the flag's default applies. */
  setRule(
    flagId: string,
    scope: FlagScope,
    targetId: string,
    enabled: boolean | null,
  ): Observable<FeatureFlag> {
    return this.api.put<FeatureFlag>(`${this.path(flagId)}/rules`, { scope, targetId, enabled });
  }

  setRollout(flagId: string, rolloutPercent: number): Observable<FeatureFlag> {
    return this.api.patch<FeatureFlag>(`${this.path(flagId)}/rollout`, { rolloutPercent });
  }

  archive(flagId: string): Observable<FeatureFlag> {
    return this.api.patch<FeatureFlag>(`${this.path(flagId)}/archive`);
  }

  restore(flagId: string): Observable<FeatureFlag> {
    return this.api.patch<FeatureFlag>(`${this.path(flagId)}/restore`);
  }

  overrides(flagId: string): Observable<FlagOverride[]> {
    return this.api.get<FlagOverride[]>(`${this.path(flagId)}/overrides`);
  }

  /** Forces the flag on or off for every branch of one tenant. */
  setOverride(
    flagId: string,
    adminId: string,
    enabled: boolean,
    reason: string | null,
  ): Observable<FlagOverride> {
    return this.api.put<FlagOverride>(
      `${this.path(flagId)}/overrides/${encodeURIComponent(adminId)}`,
      { enabled, reason },
    );
  }

  removeOverride(flagId: string, adminId: string): Observable<{ flagId: string; adminId: string }> {
    return this.api.delete(`${this.path(flagId)}/overrides/${encodeURIComponent(adminId)}`);
  }

  /** Flag and industry change history, newest first. */
  history(page = 1, limit = 10): Observable<Page<AuditLogEntry>> {
    return this.api.getPage<AuditLogEntry>(`${this.base}/history`, { page, limit });
  }

  /** Which features a branch gets right now, and why. */
  evaluate(branchId: string): Observable<FlagEvaluation> {
    return this.api.get<FlagEvaluation>(`${this.base}/evaluate`, { branchId });
  }

  private path(flagId: string): string {
    return `${this.base}/${encodeURIComponent(flagId)}`;
  }
}
