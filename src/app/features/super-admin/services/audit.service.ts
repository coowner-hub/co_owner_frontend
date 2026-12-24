import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Page } from '../../../core/models/api.model';
import { AuditLogEntry, AuditLogFilters, AuditLogQuery } from '../models/audit.model';

/** Platform audit log (`/super-admin/audit-logs`). Read-only. */
@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/audit-logs';

  /** Newest first. */
  list(query: AuditLogQuery = {}): Observable<Page<AuditLogEntry>> {
    return this.api.getPage<AuditLogEntry>(this.base, { ...query });
  }

  filters(): Observable<AuditLogFilters> {
    return this.api.get<AuditLogFilters>(`${this.base}/filters`);
  }

  /** CSV of the same filters (no paging, at most 10,000 rows). The export is itself audited. */
  export(query: Omit<AuditLogQuery, 'page' | 'limit'> = {}): Observable<Blob> {
    return this.api.download(`${this.base}/export`, { ...query });
  }
}
