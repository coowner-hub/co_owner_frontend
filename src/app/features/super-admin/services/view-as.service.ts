import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, catchError, map, of, switchMap, tap, throwError } from 'rxjs';

import { Page, QueryParams } from '../../../core/models/api.model';
import { AuthSession } from '../../../core/models/auth.model';
import { VIEW_AS_TOKEN } from '../../../core/interceptors/auth.interceptor';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { at, isObject, list, str } from '../../../shared/utils/read';
import { ImpersonationStart } from '../models/tenant.model';
import { TenantsService } from './tenants.service';

/** A read-only "view as tenant" session, held in memory only (never saved to the browser). */
export interface ViewAsSession {
  token: string;
  tenantId: string;
  tenantName: string;
  /** The impersonation's ID, to end it early; unknown for a pasted token we couldn't match. */
  sessionId: string | null;
  expiresAt: string | null;
  source: 'started' | 'pasted';
}

/** The owner account the token signs in as (`GET /auth/me`). */
export interface ViewAsProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  impersonatedBy: string;
}

const TENANT_ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE'];

/** Reads a JWT's payload without checking it (the API does that); null if it isn't a JWT. */
export function jwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
    const payload: unknown = JSON.parse(json);
    return isObject(payload) ? payload : null;
  } catch {
    return null;
  }
}

/** When a JWT expires (its `exp`), as ISO; null when it has none. */
export function jwtExpiry(token: string): string | null {
  const exp = jwtPayload(token)?.['exp'];
  return typeof exp === 'number' ? new Date(exp * 1000).toISOString() : null;
}

export function readProfile(raw: unknown): ViewAsProfile {
  const user = at(raw, 'user') ?? raw;
  return {
    id: str(user, 'id', 'userId'),
    name: str(user, 'businessName', 'profile.businessName', 'name'),
    email: str(user, 'email'),
    role: str(user, 'role'),
    impersonatedBy: str(
      user,
      'impersonatedBy.name',
      'impersonatedBy.email',
      'impersonatedBy.staffName',
      'impersonatedBy',
    ),
  };
}

/**
 * The view-as session and the tenant-side reads made with its token. Starting one needs
 * `TENANTS` FULL; the token is the owner's access token, GET only, for 15 minutes, with no
 * refresh. It lives in memory: a page reload or signing out ends the view.
 */
@Injectable({ providedIn: 'root' })
export class ViewAsService {
  private readonly api = inject(ApiService);
  private readonly tenantsApi = inject(TenantsService);
  private readonly auth = inject(AuthService);

  readonly session = signal<ViewAsSession | null>(null);
  /** Why the last session closed, shown on the start screen. */
  readonly endedNotice = signal('');
  private readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;

  /** Seconds left, or null when the expiry isn't known. */
  readonly secondsLeft = computed(() => {
    const expires = this.session()?.expiresAt;
    if (!expires) return null;
    return Math.max(0, Math.round((new Date(expires).getTime() - this.now()) / 1000));
  });

  constructor() {
    // Signing out of the console ends the view too.
    this.auth.currentUser$?.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((user) => {
      if (!user && this.session()) this.clear('');
    });
  }

  /** Opens a session started from the console (`POST /tenants/{id}/impersonate`). */
  begin(start: ImpersonationStart, tenant: { id: string; name: string }): void {
    this.set({
      token: start.accessToken,
      tenantId: tenant.id,
      tenantName: tenant.name,
      sessionId: start.sessionId || null,
      expiresAt: start.expiresAt || jwtExpiry(start.accessToken),
      source: 'started',
    });
  }

  /** Starts a session for a tenant and opens it. */
  start(tenant: { id: string; name: string }, reason: string): Observable<ViewAsSession> {
    return this.tenantsApi.impersonate(tenant.id, reason).pipe(
      map((start) => {
        this.begin(start, tenant);
        return this.session()!;
      }),
    );
  }

  /**
   * Opens a token started elsewhere (e.g. copied from a tenant's Sessions tab). Checks it with
   * `GET /auth/me`, refuses staff tokens, and looks up its session so it can be ended early.
   */
  openToken(raw: string): Observable<ViewAsSession> {
    const token = raw.trim().replace(/^Bearer\s+/i, '');
    if (!jwtPayload(token)) return throwError(() => new Error('That doesn’t look like a token.'));
    const expiresAt = jwtExpiry(token);
    if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
      return throwError(() => new Error('This token has expired. Start a new session.'));
    }
    return this.api.get<unknown>('/auth/me', undefined, this.context(token)).pipe(
      map(readProfile),
      switchMap((profile) => {
        if (!TENANT_ROLES.includes(profile.role)) {
          return throwError(() => new Error('This isn’t a tenant’s read-only token.'));
        }
        return this.findSessionId(profile.id, expiresAt).pipe(
          map((sessionId) => ({ profile, sessionId })),
        );
      }),
      map(({ profile, sessionId }) => {
        this.set({
          token,
          tenantId: profile.id,
          tenantName: profile.name || profile.email || 'Tenant',
          sessionId,
          expiresAt,
          source: 'pasted',
        });
        return this.session()!;
      }),
      catchError((err) =>
        throwError(() =>
          err instanceof HttpErrorResponse && err.status === 401
            ? new Error('This token isn’t valid any more. Start a new session.')
            : err,
        ),
      ),
    );
  }

  /** Ends the session at the API when we know its ID (and may), then closes the view. */
  end(): Observable<unknown> {
    const s = this.session();
    if (!s) return of(null);
    const close = () => this.clear(`The session for ${s.tenantName} was ended.`);
    if (!s.sessionId || !this.auth.can('TENANTS', 'EDIT')) {
      close();
      return of(null);
    }
    return this.tenantsApi.endImpersonation(s.sessionId).pipe(tap(close));
  }

  clear(notice: string): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.session.set(null);
    this.endedNotice.set(notice);
  }

  // ---------- Reads with the tenant's token ----------

  profile(): Observable<ViewAsProfile> {
    return this.read((c) => this.api.get<unknown>('/auth/me', undefined, c).pipe(map(readProfile)));
  }

  devices(): Observable<AuthSession[]> {
    return this.read((c) =>
      this.api
        .get<unknown>('/auth/sessions', undefined, c)
        .pipe(map((d) => (Array.isArray(d) ? d : list(d, 'sessions')) as unknown as AuthSession[])),
    );
  }

  tickets(query: QueryParams = {}): Observable<Page<unknown>> {
    return this.read((c) => this.api.getPage<unknown>('/support/tickets', query, c));
  }

  ticket(id: string): Observable<unknown> {
    return this.read((c) =>
      this.api.get<unknown>(`/support/tickets/${encodeURIComponent(id)}`, undefined, c),
    );
  }

  /** Owners only; returns 403 for a manager or employee token. */
  marketingSettings(): Observable<unknown> {
    return this.read((c) => this.api.get<unknown>('/marketing/settings', undefined, c));
  }

  campaigns(query: QueryParams = {}): Observable<Page<unknown>> {
    return this.read((c) => this.api.getPage<unknown>('/marketing/campaigns', query, c));
  }

  campaign(id: string): Observable<unknown> {
    return this.read((c) =>
      this.api.get<unknown>(`/marketing/campaigns/${encodeURIComponent(id)}`, undefined, c),
    );
  }

  // ---------- Internals ----------

  private set(session: ViewAsSession): void {
    this.endedNotice.set('');
    this.session.set(session);
    this.now.set(Date.now());
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.now.set(Date.now());
      if (this.secondsLeft() === 0) {
        this.clear(`The session for ${session.tenantName} ended: its 15 minutes ran out.`);
      }
    }, 1000);
  }

  private context(token: string): HttpContext {
    return new HttpContext().set(VIEW_AS_TOKEN, token);
  }

  /** Runs a read with the session's token; a 401 means it has expired or was ended. */
  private read<T>(call: (context: HttpContext) => Observable<T>): Observable<T> {
    const s = this.session();
    if (!s) return throwError(() => new Error('No read-only session is open.'));
    return call(this.context(s.token)).pipe(
      catchError((err) => {
        if (err instanceof HttpErrorResponse && err.status === 401 && this.session() === s) {
          this.clear(`The session for ${s.tenantName} has ended or expired.`);
        }
        return throwError(() => err);
      }),
    );
  }

  /** The active impersonation matching a pasted token, so "End session" can end it at the API. */
  private findSessionId(tenantId: string, expiresAt: string | null): Observable<string | null> {
    if (!tenantId || !this.auth.can('TENANTS', 'VIEW')) return of(null);
    return this.tenantsApi.impersonations(tenantId).pipe(
      map((sessions) => {
        const active = sessions.filter((s) => s.active);
        if (!expiresAt) return active.length === 1 ? active[0].id : null;
        const target = new Date(expiresAt).getTime();
        const match = active.find(
          (s) => s.expiresAt && Math.abs(new Date(s.expiresAt).getTime() - target) < 60_000,
        );
        return match?.id ?? null;
      }),
      catchError(() => of(null)),
    );
  }
}
