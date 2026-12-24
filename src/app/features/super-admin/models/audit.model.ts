import { PlatformRole } from '../../../core/models/api.model';

/** One audit entry from `GET /super-admin/audit-logs`. Written by the backend; never edited. */
export interface AuditLogEntry {
  id: string;
  createdAt: string;
  /** `null` for actions the system took on its own (e.g. a trial expiring). */
  actor: { id: string; name: string; email: string; platformRole: PlatformRole | null } | null;
  /** Machine value such as `TENANT_SUSPENDED`; `actionLabel` is the readable form. */
  action: string;
  actionLabel: string;
  entity: string;
  entityId: string | null;
  targetLabel: string | null;
  summary: string | null;
  /** `{ field: { from, to } }` */
  changes: Record<string, { from?: unknown; to?: unknown } | unknown> | null;
  metadata: Record<string, unknown> | null;
  /** The tenant (admin user) the action concerns, if any. */
  adminId: string | null;
  branchId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

/** `GET /super-admin/audit-logs/filters`: options for the dropdowns. */
export interface AuditLogFilters {
  actions: { value: string; label: string }[];
  staff: { id: string; name: string; platformRole: PlatformRole | null }[];
}

export interface AuditLogQuery {
  search?: string;
  actorId?: string;
  /** Tenant (admin user) ID. */
  adminId?: string;
  action?: string;
  /** ISO date-time. */
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}
