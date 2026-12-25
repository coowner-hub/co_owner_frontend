import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TimeoutError, finalize, timeout } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { AuthShowcase } from '../../components/auth-showcase/auth-showcase';
import { apiErrorMessage } from '../../../../shared/utils/api-error';

/** Give up on a stalled login request instead of spinning forever. */
const LOGIN_TIMEOUT_MS = 15000;

/** `?password=` values the change- and reset-password pages send here. */
const PASSWORD_NOTICES: Record<string, string> = {
  changed: 'Your password has been changed. Sign in with your new password.',
  reset: 'Your password has been reset. Sign in with your new password.',
};

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShowcase],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  readonly currentYear = new Date().getFullYear();

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  // Signals, not plain fields: the app is zoneless, so a plain field set inside
  // an HTTP callback does not re-render until some unrelated event happens.
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  /** Set when the change/reset-password page sends the user here to sign in again. */
  readonly successMessage = signal(
    PASSWORD_NOTICES[inject(ActivatedRoute).snapshot.queryParamMap.get('password') ?? ''] ?? '',
  );

  loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  togglePassword(): void {
    this.showPassword.update((value) => !value);
  }

  submit(): void {
    if (this.loginForm.invalid || this.loading()) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService
      .login(this.loginForm.getRawValue())
      .pipe(
        timeout(LOGIN_TIMEOUT_MS),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage.set(response.message);
            return;
          }

          const user = response.data.user;

          if (user.status !== 'ACTIVE') {
            this.authService.clearSession();
            this.errorMessage.set('Your account is not active.');
            return;
          }

          if (user.mustChangePassword) {
            this.router.navigate(['/auth/change-password']);
            return;
          }

          this.navigateByRole(user.role);
        },

        error: (error) => {
          if (error instanceof TimeoutError) {
            this.errorMessage.set('The server is taking too long to respond. Please try again.');
          } else if (error?.status === 0) {
            this.errorMessage.set(
              'Unable to reach the server. Check your connection and try again.',
            );
          } else {
            this.errorMessage.set(
              apiErrorMessage(error, 'Unable to login. Please check your credentials.'),
            );
          }
        },
      });
  }

  private navigateByRole(role: string): void {
    const dashboardRoutes: Record<string, string> = {
      SUPER_ADMIN: '/super-admin/dashboard',
      ADMIN: '/admin/dashboard',
      MANAGER: '/manager/dashboard',
      EMPLOYEE: '/employee/dashboard',
    };

    const route = dashboardRoutes[role];

    if (!route) {
      this.authService.clearSession();
      this.errorMessage.set('Invalid user role.');
      return;
    }

    this.router.navigateByUrl(route);
  }
}
