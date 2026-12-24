import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Page } from '../../../core/models/api.model';
import { list, str } from '../../../shared/utils/read';
import { AuditLogEntry } from '../models/audit.model';
import {
  ImpersonationSession,
  ImpersonationStart,
  BranchCard,
  ChangePlanRequest,
  CreateBranchRequest,
  CreateTenantRequest,
  PaymentStatus,
  PlanQuote,
  RenewRequest,
  TenantDetail,
  TenantListQuery,
  TenantNote,
  TenantPayment,
  TenantRow,
  TenantSummary,
  UpdateBranchRequest,
  UpdateTenantRequest,
} from '../models/tenant.model';

type ListFilters = Omit<TenantListQuery, 'page' | 'limit' | 'sortBy' | 'sortOrder'>;

/**
 * Tenants (`/super-admin/tenants`): the owner accounts, their branches and each branch's
 * subscription. Plan changes, renewals and cancellations are per branch.
 */
@Injectable({ providedIn: 'root' })
export class TenantsService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/tenants';

  // ---------- Tenants ----------

  list(query: TenantListQuery = {}): Observable<Page<TenantRow>> {
    return this.api.getPage<TenantRow>(this.base, { ...query });
  }

  summary(): Observable<TenantSummary> {
    return this.api.get<TenantSummary>(`${this.base}/summary`);
  }

  /** CSV with the list's filters (at most 10,000 rows). */
  export(filters: ListFilters = {}): Observable<Blob> {
    return this.api.download(`${this.base}/export`, { ...filters });
  }

  get(adminId: string): Observable<TenantDetail> {
    return this.api.get<TenantDetail>(`${this.base}/${adminId}`);
  }

  create(body: CreateTenantRequest): Observable<Record<string, unknown>> {
    return this.api.post<Record<string, unknown>>(this.base, body);
  }

  update(adminId: string, body: UpdateTenantRequest): Observable<unknown> {
    return this.api.patch(`${this.base}/${adminId}`, body);
  }

  /** Signs out and blocks the owner and everyone in their branches. */
  /**
   * `DELETE /super-admin/tenants/{adminId}` (`TENANTS` = `FULL`). Can't be undone: subscriptions
   * are cancelled, branches removed, everyone disabled. Payments and invoices are kept.
   */
  remove(adminId: string, confirmBusinessName: string, reason: string): Observable<unknown> {
    return this.api.delete(`/super-admin/tenants/${adminId}`, { confirmBusinessName, reason });
  }

  /** Start a 15-minute read-only session as the owner (`reason` 10–500 characters). */
  impersonate(adminId: string, reason: string): Observable<ImpersonationStart> {
    return this.api
      .post<unknown>(`${this.base}/${encodeURIComponent(adminId)}/impersonate`, { reason })
      .pipe(
        map((d) => ({
          accessToken: str(d, 'accessToken', 'token'),
          sessionId: str(d, 'impersonation.id', 'sessionId', 'id'),
          expiresAt: str(d, 'impersonation.expiresAt', 'expiresAt'),
        })),
      );
  }

  /** The tenant's last 50 view-as sessions. */
  impersonations(adminId: string): Observable<ImpersonationSession[]> {
    return this.api.get<unknown>(`${this.base}/${encodeURIComponent(adminId)}/impersonations`).pipe(
      map((raw) =>
        list(raw, 'sessions', 'items', 'data').map((s) => {
          const endedAt = str(s, 'endedAt') || null;
          const expiresAt = str(s, 'expiresAt') || null;
          return {
            id: str(s, 'id'),
            staff: str(s, 'staff.name', 'staffUser.name', 'createdBy.name', 'by.name'),
            reason: str(s, 'reason'),
            startedAt: str(s, 'startedAt', 'createdAt') || null,
            expiresAt,
            endedAt,
            active: !endedAt && !!expiresAt && new Date(expiresAt).getTime() > Date.now(),
          };
        }),
      ),
    );
  }

  endImpersonation(impersonationId: string): Observable<unknown> {
    return this.api.post(`${this.base}/impersonations/${encodeURIComponent(impersonationId)}/end`);
  }

  suspend(adminId: string, reason: string): Observable<unknown> {
    return this.api.patch(`${this.base}/${adminId}/suspend`, { reason });
  }

  activate(adminId: string, reason: string): Observable<unknown> {
    return this.api.patch(`${this.base}/${adminId}/activate`, { reason });
  }

  /** Leave the password out to have the API generate one; it's returned once. */
  resetPassword(
    adminId: string,
    temporaryPassword?: string,
  ): Observable<{ temporaryPassword: string }> {
    return this.api
      .post<unknown>(
        `${this.base}/${adminId}/reset-password`,
        temporaryPassword ? { temporaryPassword } : {},
      )
      .pipe(
        map((d) => ({
          // Returned once; if the API doesn't echo a password we chose, show the one we sent.
          temporaryPassword:
            str(d, 'temporaryPassword', 'password', 'tempPassword', 'newPassword') ||
            temporaryPassword ||
            '',
        })),
      );
  }

  payments(
    adminId: string,
    query: { page?: number; limit?: number; status?: PaymentStatus | '' } = {},
  ): Observable<Page<TenantPayment>> {
    return this.api.getPage<TenantPayment>(`${this.base}/${adminId}/payments`, { ...query });
  }

  activity(adminId: string, page = 1, limit = 20): Observable<Page<AuditLogEntry>> {
    return this.api.getPage<AuditLogEntry>(`${this.base}/${adminId}/activity`, { page, limit });
  }

  notes(adminId: string, page = 1, limit = 20): Observable<Page<TenantNote>> {
    return this.api.getPage<TenantNote>(`${this.base}/${adminId}/notes`, { page, limit });
  }

  addNote(adminId: string, body: string): Observable<TenantNote> {
    return this.api.post<TenantNote>(`${this.base}/${adminId}/notes`, { body });
  }

  // ---------- Branches ----------

  branches(adminId: string): Observable<BranchCard[]> {
    return this.api.get<BranchCard[]>(`${this.base}/${adminId}/branches`);
  }

  addBranch(adminId: string, body: CreateBranchRequest): Observable<Record<string, unknown>> {
    return this.api.post<Record<string, unknown>>(`${this.base}/${adminId}/branches`, body);
  }

  /** Branch detail with its full subscription history. The API doesn't fix its shape. */
  branch(branchId: string): Observable<Record<string, unknown>> {
    return this.api.get<Record<string, unknown>>(`${this.base}/branches/${branchId}`);
  }

  updateBranch(branchId: string, body: UpdateBranchRequest): Observable<unknown> {
    return this.api.patch(`${this.base}/branches/${branchId}`, body);
  }

  suspendBranch(branchId: string, reason: string): Observable<unknown> {
    return this.api.patch(`${this.base}/branches/${branchId}/suspend`, { reason });
  }

  activateBranch(branchId: string, reason: string): Observable<unknown> {
    return this.api.patch(`${this.base}/branches/${branchId}/activate`, { reason });
  }

  // ---------- Branch subscription ----------

  /** Read-only preview of what `changePlan` would do with the same values. */
  quote(
    branchId: string,
    query: { planCode: string; billingCycle: string; applyAt?: string },
  ): Observable<PlanQuote> {
    return this.api.get<PlanQuote>(`${this.sub(branchId)}/quote`, { ...query });
  }

  /** `data.outcome` is ACTIVATED, PAYMENT_PENDING or SCHEDULED. */
  changePlan(branchId: string, body: ChangePlanRequest): Observable<{ outcome?: string }> {
    return this.api.post<{ outcome?: string }>(`${this.sub(branchId)}/change`, body);
  }

  cancelScheduledChange(branchId: string): Observable<unknown> {
    return this.api.delete(`${this.sub(branchId)}/scheduled-change`);
  }

  renew(branchId: string, body: RenewRequest): Observable<unknown> {
    return this.api.post(`${this.sub(branchId)}/renew`, body);
  }

  extendTrial(branchId: string, days: number, reason: string): Observable<unknown> {
    return this.api.post(`${this.sub(branchId)}/extend-trial`, { days, reason });
  }

  cancel(branchId: string, when: 'NOW' | 'PERIOD_END', reason: string): Observable<unknown> {
    return this.api.post(`${this.sub(branchId)}/cancel`, { when, reason });
  }

  /** Undoes a cancel-at-period-end. */
  resume(branchId: string): Observable<unknown> {
    return this.api.post(`${this.sub(branchId)}/resume`, {});
  }

  private sub(branchId: string): string {
    return `${this.base}/branches/${branchId}/subscription`;
  }
}
