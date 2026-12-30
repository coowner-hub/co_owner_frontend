import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { PaginationMeta } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import {
  CampaignDetail,
  CampaignQuery,
  CampaignQueueMeta,
  CampaignRow,
  CostQuery,
  CostRow,
  CostTotals,
  MessagingOverview,
  MessagingPeriod,
  RejectReason,
  TenantHealthDetail,
  TenantHealthQuery,
  TenantHealthRow,
  TenantHealthUpdate,
} from '../models/campaign.model';
import {
  readCampaignDetail,
  readCampaignRow,
  readCostRow,
  readCostTotals,
  readHealthDetail,
  readHealthRow,
  readOverview,
  readQueueMeta,
} from '../utils/campaign-read';
import { list, str } from '../../../shared/utils/read';

export interface Listed<T, M = unknown> {
  data: T[];
  meta: PaginationMeta;
  extra: M;
}

/**
 * Campaign approvals, tenant health and costs (`/super-admin/messaging/...`). Viewing needs
 * `MESSAGING` ≥ `VIEW`; approving, rejecting and messaging an owner `EDIT`; pausing marketing,
 * limits and cancelling a campaign `FULL`; recording a manual payment `BILLING` ≥ `EDIT`.
 */
@Injectable({ providedIn: 'root' })
export class CampaignsService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/messaging';

  /** The four header cards. */
  overview(query: MessagingPeriod & { industry?: string } = {}): Observable<MessagingOverview> {
    return this.api.get<unknown>(`${this.base}/overview`, { ...query }).pipe(map(readOverview));
  }

  // ---------- Needs review ----------

  campaigns(query: CampaignQuery = {}): Observable<Listed<CampaignRow, CampaignQueueMeta>> {
    return this.api.getPage<unknown>(`${this.base}/campaigns`, { ...query }).pipe(
      map(({ data, meta }) => ({
        data: data.map(readCampaignRow),
        meta,
        extra: readQueueMeta(meta),
      })),
    );
  }

  exportCampaigns(query: CampaignQuery = {}): Observable<Blob> {
    return this.api.download(`${this.base}/campaigns/export`, { ...query });
  }

  campaign(campaignId: string): Observable<CampaignDetail> {
    return this.api.get<unknown>(this.campaignPath(campaignId)).pipe(map(readCampaignDetail));
  }

  rejectReasons(): Observable<RejectReason[]> {
    return this.api.get<unknown>(`${this.base}/campaigns/reject-reasons`).pipe(
      map((data) =>
        list(data, 'reasons', 'items')
          .map((r) => ({ key: str(r, 'key', 'value', 'code'), label: str(r, 'label', 'name') }))
          .filter((r) => r.key),
      ),
    );
  }

  approve(campaignId: string): Observable<CampaignDetail> {
    return this.api
      .post<unknown>(`${this.campaignPath(campaignId)}/approve`)
      .pipe(map(readCampaignDetail));
  }

  /** Without ids: every waiting campaign that passed all checks. */
  approvePassed(campaignIds?: string[]): Observable<{ approved: number; skipped: number }> {
    return this.api
      .post<unknown>(`${this.base}/campaigns/approve-passed`, campaignIds ? { campaignIds } : {})
      .pipe(
        map((data) => ({
          approved: countOf(data, 'approved'),
          skipped: countOf(data, 'skipped'),
        })),
      );
  }

  /** `note` is required when the reason is OTHER. */
  reject(campaignId: string, body: { reason: string; note?: string }): Observable<CampaignDetail> {
    return this.api
      .post<unknown>(`${this.campaignPath(campaignId)}/reject`, body)
      .pipe(map(readCampaignDetail));
  }

  markPaid(
    campaignId: string,
    body: { method: string; referenceNo?: string },
  ): Observable<CampaignDetail> {
    return this.api
      .post<unknown>(`${this.campaignPath(campaignId)}/mark-paid`, body)
      .pipe(map(readCampaignDetail));
  }

  cancel(campaignId: string, reason: string): Observable<unknown> {
    return this.api.post<unknown>(`${this.campaignPath(campaignId)}/cancel`, { reason });
  }

  // ---------- Tenant health ----------

  tenantHealth(query: TenantHealthQuery = {}): Observable<Listed<TenantHealthRow>> {
    return this.api
      .getPage<unknown>(`${this.base}/tenant-health`, { ...query })
      .pipe(map(({ data, meta }) => ({ data: data.map(readHealthRow), meta, extra: meta })));
  }

  exportTenantHealth(query: TenantHealthQuery = {}): Observable<Blob> {
    return this.api.download(`${this.base}/tenant-health/export`, { ...query });
  }

  tenantHealthDetail(
    adminId: string,
    period: MessagingPeriod = {},
  ): Observable<TenantHealthDetail> {
    return this.api
      .get<unknown>(this.healthPath(adminId), { ...period })
      .pipe(map(readHealthDetail));
  }

  /** `{ marketingStatus: 'ACTIVE' }` resumes; pausing needs a reason; `dailyLimit: null` = default. */
  updateTenantHealth(adminId: string, body: TenantHealthUpdate): Observable<TenantHealthDetail> {
    return this.api.patch<unknown>(this.healthPath(adminId), body).pipe(map(readHealthDetail));
  }

  /** E-mails the owner; 502 if it couldn't be sent. */
  messageOwner(adminId: string, body: { subject: string; message: string }): Observable<unknown> {
    return this.api.post<unknown>(`${this.healthPath(adminId)}/message-owner`, body);
  }

  // ---------- Costs ----------

  costs(query: CostQuery = {}): Observable<Listed<CostRow, CostTotals>> {
    return this.api.getPage<unknown>(`${this.base}/costs`, { ...query }).pipe(
      map(({ data, meta }) => ({
        data: data.map(readCostRow),
        meta,
        extra: readCostTotals(meta),
      })),
    );
  }

  exportCosts(query: CostQuery = {}): Observable<Blob> {
    return this.api.download(`${this.base}/costs/export`, { ...query });
  }

  private campaignPath(campaignId: string): string {
    return `${this.base}/campaigns/${encodeURIComponent(campaignId)}`;
  }

  private healthPath(adminId: string): string {
    return `${this.base}/tenant-health/${encodeURIComponent(adminId)}`;
  }
}

/** `approved` / `skipped` may come back as a count or as a list of campaigns. */
function countOf(data: unknown, key: string): number {
  const items = list(data, key, `${key}.items`);
  if (items.length) return items.length;
  const n = Number(str(data, key, `${key}Count`, `${key}.count`));
  return Number.isFinite(n) ? n : 0;
}
