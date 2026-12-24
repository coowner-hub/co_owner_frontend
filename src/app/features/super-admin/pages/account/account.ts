import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AuthSession } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';

/** "Chrome on Windows" from a user-agent string, as far as it can tell. */
export function deviceName(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /PostmanRuntime|curl|node/i.test(ua)
              ? 'API client'
              : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

/**
 * The signed-in staff member: profile and devices (`/auth/me`, `/auth/sessions`).
 * No change-password form here on purpose; staff use Forgot password, and a forced
 * change goes through /auth/change-password.
 */
@Component({
  selector: 'app-super-admin-account',
  standalone: true,
  imports: [],
  templateUrl: './account.html',
  styleUrl: './account.css',
})
export class Account {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;
  readonly deviceName = deviceName;

  readonly user = signal(this.auth.currentUser);

  readonly sessions = signal<AuthSession[] | null>(null);
  readonly sessionsError = signal('');
  readonly revoking = signal<string | null>(null);
  readonly signingOutAll = signal(false);
  readonly confirmAll = signal(false);

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
    // Refresh name, role and permissions from /auth/me.
    this.auth.loadMe().subscribe({ next: (u) => u && this.user.set(u), error: () => undefined });
    this.loadSessions();
  }

  roleLabel(): string {
    const role = this.user()?.platformRole ?? this.user()?.role ?? '';
    return role
      .toLowerCase()
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  loadSessions(): void {
    this.sessionsError.set('');
    this.auth.sessions().subscribe({
      next: (list) =>
        this.sessions.set(
          [...list].sort(
            (a, b) =>
              Number(b.isCurrentSession) - Number(a.isCurrentSession) ||
              b.createdAt.localeCompare(a.createdAt),
          ),
        ),
      error: (err) =>
        this.sessionsError.set(apiErrorMessage(err, 'Couldn’t load your signed-in devices.')),
    });
  }

  revoke(session: AuthSession): void {
    if (this.revoking()) return;
    this.revoking.set(session.sessionId);
    this.auth.revokeSession(session.sessionId).subscribe({
      next: () => {
        this.revoking.set(null);
        if (session.isCurrentSession) {
          this.auth.clearSession();
          this.router.navigateByUrl('/auth/login');
          return;
        }
        this.show('Device signed out');
        this.loadSessions();
      },
      error: (err) => {
        this.revoking.set(null);
        this.show(apiErrorMessage(err, 'Couldn’t sign that device out.'), true);
      },
    });
  }

  signOutEverywhere(): void {
    if (this.signingOutAll()) return;
    this.signingOutAll.set(true);
    this.auth.logoutAll().subscribe({
      next: () => this.router.navigateByUrl('/auth/login'),
      error: (err) => {
        this.signingOutAll.set(false);
        this.show(apiErrorMessage(err, 'Couldn’t sign out everywhere.'), true);
      },
    });
  }

  private show(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
