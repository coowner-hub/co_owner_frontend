import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AuthSession } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { STRONG_PASSWORD } from '../../../../shared/utils/password';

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

/** The signed-in staff member: profile, password and devices (`/auth/me`, `/auth/sessions`). */
@Component({
  selector: 'app-super-admin-account',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './account.html',
  styleUrl: './account.css',
})
export class Account {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;
  readonly deviceName = deviceName;

  readonly user = signal(this.auth.currentUser);

  readonly sessions = signal<AuthSession[] | null>(null);
  readonly sessionsError = signal('');
  readonly revoking = signal<string | null>(null);
  readonly signingOutAll = signal(false);
  readonly confirmAll = signal(false);

  readonly passwordForm = this.fb.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, Validators.pattern(STRONG_PASSWORD)]],
    confirmPassword: ['', Validators.required],
  });
  readonly savingPassword = signal(false);
  readonly passwordErrors = signal<Record<string, string>>({});
  readonly passwordMessage = signal('');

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

  mismatch(): boolean {
    const v = this.passwordForm.getRawValue();
    return !!v.confirmPassword && v.newPassword !== v.confirmPassword;
  }

  invalid(name: 'currentPassword' | 'newPassword' | 'confirmPassword'): boolean {
    const c = this.passwordForm.controls[name];
    return c.invalid && c.touched;
  }

  changePassword(): void {
    if (this.savingPassword()) return;
    if (this.passwordForm.invalid || this.mismatch()) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    this.savingPassword.set(true);
    this.passwordErrors.set({});
    this.passwordMessage.set('');
    this.auth.changePassword(this.passwordForm.getRawValue()).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.auth.completePasswordChange();
        this.passwordForm.reset();
        this.passwordMessage.set('Password changed.');
        this.loadSessions();
      },
      error: (err) => {
        this.savingPassword.set(false);
        this.passwordErrors.set(apiFieldErrors(err));
        this.show(apiErrorMessage(err, 'Couldn’t change your password.'), true);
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
