
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import {
  BehaviorSubject,
  Observable,
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap
} from 'rxjs';

import {
  PERMISSION_LEVELS,
  PermissionArea,
  PermissionLevel
} from '../models/api.model';

import { environment } from '../../../environments/environment';

import {
  LoginRequest,
  LoginResponse,
  AuthUser,
  RefreshResponse,
  ChangePasswordRequest,
  ApiResponse,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  AuthSession,
} from "../models/auth.model";

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private http = inject(HttpClient);

  private readonly apiUrl = environment.apiUrl;

  private readonly endpoints = {
    login: '/auth/super-admin/login',
    changePassword: '/auth/change-password',
    refresh: '/auth/refresh'
  };

  private accessToken: string | null = null;

  private currentUserSubject =
    new BehaviorSubject<AuthUser | null>(null);

  currentUser$ = this.currentUserSubject.asObservable();

  private refreshRequest$?: Observable<RefreshResponse>;

  get currentUser(): AuthUser | null {
    return this.currentUserSubject.value;
  }

  get token(): string | null {
    return this.accessToken;
  }

  get isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  get mustChangePassword(): boolean {
    return this.currentUser?.mustChangePassword === true;
  }

  // LOGIN
  login(payload: LoginRequest): Observable<LoginResponse> {

    return this.http.post<LoginResponse>(
      `${this.apiUrl}${this.endpoints.login}`,
      payload,
      { withCredentials: true }
    ).pipe(
      tap(response => {
        if (response.success && response.data) {
          this.setSession(
            response.data.accessToken,
            response.data.user
          );
        }
      }),
      switchMap(response => this.ensurePermissions(response))
    );
  }

  // SAVE SESSION IN MEMORY
  private setSession(
    accessToken: string,
    user: AuthUser
  ): void {

    this.accessToken = accessToken;

    this.currentUserSubject.next(user);
  }

  // UPDATE ACCESS TOKEN
  private updateAccessToken(
    response: RefreshResponse
  ): void {

    this.accessToken = response.data.accessToken;

    if (response.data.user) {
      this.currentUserSubject.next(this.keepPasswordFlag(response.data.user));
    }
  }

  // REFRESH ACCESS TOKEN
  refreshAccessToken(): Observable<RefreshResponse> {

    if (!this.refreshRequest$) {

      this.refreshRequest$ = this.http.post<RefreshResponse>(
        `${this.apiUrl}${this.endpoints.refresh}`,
        {},
        { withCredentials: true }
      ).pipe(
        tap(response => {
          if (!response.success || !response.data?.accessToken) {
            throw new Error('Invalid refresh response');
          }
          this.updateAccessToken(response);
        }),
        finalize(() => {
          this.refreshRequest$ = undefined;
        }),
        shareReplay(1)
      );
    }

    return this.refreshRequest$;
  }

  // CHANGE PASSWORD
  changePassword(
    payload: ChangePasswordRequest
  ): Observable<ApiResponse> {

    return this.http.post<ApiResponse>(
      `${this.apiUrl}${this.endpoints.changePassword}`,
      payload,
      { withCredentials: true }
    );
  }

  // UPDATE USER PASSWORD STATUS
  completePasswordChange(): void {

    const user = this.currentUser;

    if (user) {
      this.currentUserSubject.next({
        ...user,
        mustChangePassword: false
      });
    }
  }

  /** True if the signed-in staff member has at least `level` on `area`. */
  can(area: PermissionArea, level: PermissionLevel = 'VIEW'): boolean {
    const user = this.currentUser;
    if (!user) return false;

    const permissions = user.permissions;
    if (!permissions || !Object.keys(permissions).length) {
      // No permission map in the response: the platform super admin has full access to
      // everything; anyone else gets none. The backend still enforces the real rules.
      const platformRole = user.platformRole ?? (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : null);
      return platformRole === 'SUPER_ADMIN';
    }

    const granted = permissions[area] ?? 'NONE';
    return PERMISSION_LEVELS.indexOf(granted) >= PERMISSION_LEVELS.indexOf(level);
  }

  // LOG OUT THIS DEVICE: revokes the refresh cookie on the server, then clears local state.
  // Local state is cleared even if the call fails, so the user is never stuck signed in.
  logout(): Observable<void> {
    return this.http
      .post<ApiResponse>(`${this.apiUrl}/auth/logout`, {}, { withCredentials: true })
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
        finalize(() => this.clearSession())
      );
  }

  // LOG OUT EVERY DEVICE
  logoutAll(): Observable<void> {
    return this.http
      .post<ApiResponse>(`${this.apiUrl}/auth/logout-all`, {}, { withCredentials: true })
      .pipe(
        map(() => undefined),
        finalize(() => this.clearSession())
      );
  }

  // ACTIVE SESSIONS (DEVICES)
  sessions(): Observable<AuthSession[]> {
    return this.http
      .get<ApiResponse<{ sessions: AuthSession[]; totalSessions?: number } | AuthSession[]>>(
        `${this.apiUrl}/auth/sessions`,
        { withCredentials: true }
      )
      // The API wraps the list: data = { sessions, totalSessions }. Accept a bare array too.
      .pipe(map(res => (Array.isArray(res.data) ? res.data : res.data?.sessions) ?? []));
  }

  revokeSession(sessionId: string): Observable<void> {
    return this.http
      .delete<ApiResponse>(
        `${this.apiUrl}/auth/sessions/${encodeURIComponent(sessionId)}`,
        { withCredentials: true }
      )
      .pipe(map(() => undefined));
  }

  // RELOAD THE CURRENT USER (role, permissions) FROM THE SERVER
  loadMe(): Observable<AuthUser | null> {
    return this.http
      .get<ApiResponse<{ user: Partial<AuthUser> }>>(`${this.apiUrl}/auth/me`, { withCredentials: true })
      .pipe(
        map(res => {
          const current = this.currentUser;
          if (!current || !res.data?.user) return current;
          const user = this.keepPasswordFlag({ ...current, ...res.data.user } as AuthUser);
          this.currentUserSubject.next(user);
          return user;
        })
      );
  }

  /**
   * The login response's `mustChangePassword: true` decides whether the change-password
   * screen is shown. A later /auth/me or /auth/refresh reply must not clear it: only a
   * successful password change does (completePasswordChange).
   */
  private keepPasswordFlag(user: AuthUser): AuthUser {
    return this.currentUser?.mustChangePassword && user.id === this.currentUser.id
      ? { ...user, mustChangePassword: true }
      : user;
  }

  /**
   * If the sign-in response carried no permission map, load it from /auth/me so the
   * UI shows the right actions. A failed lookup is ignored: can() then falls back on the role.
   */
  private ensurePermissions<T>(value: T): Observable<T> {
    const user = this.currentUser;
    if (!user || (user.permissions && Object.keys(user.permissions).length)) {
      return of(value);
    }
    return this.loadMe().pipe(
      map(() => value),
      catchError(() => of(value))
    );
  }

  // LOGOUT LOCAL SESSION
  clearSession(): void {

    this.accessToken = null;

    this.currentUserSubject.next(null);
  }

  // RESTORE SESSION AFTER PAGE REFRESH
  restoreSession(): Observable<boolean> {

    return this.refreshAccessToken().pipe(
      switchMap(response => this.ensurePermissions(response)),
      map(response => !!response.data.accessToken),
      // A failed refresh means there is no valid session.
      // The caller can continue to the login page.
    );
  }

  forgotPassword(
      payload: ForgotPasswordRequest
    ) {
      return this.http.post<ApiResponse>(
        `${this.apiUrl}/auth/forgot-password`,
        payload
      );
    }


    // RESET PASSWORD API

    resetPassword(
      payload: ResetPasswordRequest
    ) {
      return this.http.post<ApiResponse>(
        `${this.apiUrl}/auth/reset-password`,
        payload
      );
    }
}



// FORGOT PASSWORD API



