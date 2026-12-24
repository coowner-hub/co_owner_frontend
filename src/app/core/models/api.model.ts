/** Shapes shared by every endpoint of the Koowner API. */

/** Pagination block the API sends as `meta` on list endpoints. */
export interface PaginationMeta {
  page: number;
  limit: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

/** Every JSON response is wrapped as `{ success, message, data, meta? }`. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  meta?: PaginationMeta;
}

/** Error body: `{ success: false, message, errors }`. */
export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: { field: string; message: string }[] | null;
}

/** A list endpoint's rows together with its pagination. */
export interface Page<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Query string values; `null`, `undefined` and `''` are left out of the request. */
export type QueryParams = Record<string, string | number | boolean | null | undefined>;

/** Permission levels, lowest to highest. */
export const PERMISSION_LEVELS = ['NONE', 'VIEW', 'EDIT', 'FULL'] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

export type PermissionArea =
  | 'DASHBOARD'
  | 'TENANTS'
  | 'BILLING'
  | 'MESSAGING'
  | 'TICKETS'
  | 'FEATURE_FLAGS'
  | 'AUDIT_LOG'
  | 'STAFF';

export type PermissionMap = Partial<Record<PermissionArea, PermissionLevel>>;

/** Role of a platform staff member (separate from the tenant-side `UserRole`). */
export type PlatformRole = 'SUPER_ADMIN' | 'FINANCE' | 'SUPPORT' | 'READ_ONLY';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
