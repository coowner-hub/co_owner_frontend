import {
  AccountStatus,
  PermissionArea,
  PermissionLevel,
  PlatformRole,
} from '../../../core/models/api.model';

/** A platform staff member, as `/super-admin/staff` returns it. */
export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  platformRole: PlatformRole;
  status: AccountStatus;
  statusReason: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string } | null;
}

/** `GET /super-admin/staff/roles`: the read-only permission matrix. */
export interface RolePermissions {
  roles: { value: PlatformRole; label: string }[];
  levels: PermissionLevel[];
  areas: {
    value: PermissionArea;
    label: string;
    permissions: Record<PlatformRole, PermissionLevel>;
  }[];
}

export interface StaffListQuery {
  search?: string;
  platformRole?: PlatformRole | '';
  status?: AccountStatus | '';
  page?: number;
  limit?: number;
}

export interface CreateStaffRequest {
  name: string;
  email: string;
  phone?: string;
  platformRole: PlatformRole;
  initialPassword: string;
}

export interface UpdateStaffRequest {
  name?: string;
  phone?: string | null;
  platformRole?: PlatformRole;
}

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  SUPER_ADMIN: 'Super admin',
  FINANCE: 'Finance',
  SUPPORT: 'Support',
  READ_ONLY: 'Read-only',
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DISABLED: 'Disabled',
};
