
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import {
  BehaviorSubject,
  Observable,
  finalize,
  map,
  shareReplay,
  tap
} from 'rxjs';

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
      })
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
      this.currentUserSubject.next(response.data.user);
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

  // LOGOUT LOCAL SESSION
  clearSession(): void {

    this.accessToken = null;

    this.currentUserSubject.next(null);
  }

  // RESTORE SESSION AFTER PAGE REFRESH
  restoreSession(): Observable<boolean> {

    return this.refreshAccessToken().pipe(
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



