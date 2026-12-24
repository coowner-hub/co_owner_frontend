import { Component, DestroyRef, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TimeoutError, finalize, timeout } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { STRONG_PASSWORD } from '../../../../shared/utils/password';

const REQUEST_TIMEOUT_MS = 15000;

function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!confirmPassword) {
    return null;
  }

  return password === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.css',
})
export class ResetPassword {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // Signals: the app is zoneless, so state changed in HTTP callbacks must be a signal.
  readonly loading = signal(false);
  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly token = this.route.snapshot.queryParamMap.get('token') || '';

  resetForm = this.fb.nonNullable.group(
    {
      // Same rule as the API: 8–128 characters with upper, lower, digit and symbol.
      newPassword: [
        '',
        [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(128),
          Validators.pattern(STRONG_PASSWORD),
        ],
      ],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordMatchValidator },
  );

  constructor() {
    if (!this.token) {
      this.errorMessage.set('Invalid password reset link. Please request a new link.');
    }
  }

  togglePassword(field: 'new' | 'confirm'): void {
    const visible = field === 'new' ? this.showNewPassword : this.showConfirmPassword;
    visible.update((value) => !value);
  }

  submit(): void {
    if (!this.token) {
      this.errorMessage.set('Reset token is missing. Please request a new link.');
      return;
    }

    if (this.resetForm.invalid || this.loading()) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService
      .resetPassword({ token: this.token, ...this.resetForm.getRawValue() })
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.errorMessage.set(response.message);
            return;
          }

          // The reset signs the user out everywhere; drop any local session too.
          this.authService.clearSession();
          this.successMessage.set('Your password has been reset. Taking you to sign in…');
          this.resetForm.reset();

          const timer = setTimeout(() => this.router.navigate(['/auth/login']), 1500);
          this.destroyRef.onDestroy(() => clearTimeout(timer));
        },
        error: (error) => {
          this.errorMessage.set(
            error instanceof TimeoutError
              ? 'The server is taking too long to respond. Please try again.'
              : apiErrorMessage(error, 'Password reset failed. Your reset link may have expired.'),
          );
        },
      });
  }
}
