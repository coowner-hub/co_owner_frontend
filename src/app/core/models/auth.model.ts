
import { PermissionMap, PlatformRole } from './api.model';

// Kept here too so existing imports of ApiResponse from this file keep working.
export type { ApiResponse } from './api.model';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MANAGER'
  | 'EMPLOYEE';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Set for platform staff (role SUPER_ADMIN); decides what they can do in the platform admin. */
  platformRole?: PlatformRole | null;
  permissions?: PermissionMap;
  status: string;
  mustChangePassword: boolean;
}

/** An active sign-in (device) from `GET /auth/sessions`. */
export interface AuthSession {
  sessionId: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrentSession: boolean;
}

export interface AuthData {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: AuthUser;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  data: AuthData;
}

export interface RefreshResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    tokenType?: string;
    expiresIn?: number;
    user?: AuthUser;
  };
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}



export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
  confirmPassword: string;
}
