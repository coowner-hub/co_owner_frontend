import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { TimeoutError, finalize, timeout } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { STRONG_PASSWORD } from '../../../../shared/utils/password';
import { AuthShowcase } from '../../components/auth-showcase/auth-showcase';

const REQUEST_TIMEOUT_MS = 15000;

function passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!confirmPassword) {
    return null;
  }

  return password === confirmPassword ? null : { passwordMismatch: true };
}

type PasswordField = 'current' | 'new' | 'confirm';

@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [ReactiveFormsModule, NgTemplateOutlet, AuthShowcase],
  templateUrl: './change-password.html',
  // Shares the sign-in page's layout and theme.
  styleUrls: ['../login/login.css', './change-password.css'],
})
export class ChangePassword {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  // Signals: the app is zoneless, so state changed in HTTP callbacks must be a signal.
  readonly currentYear = new Date().getFullYear();
  readonly loading = signal(false);
  readonly showCurrentPassword = signal(false);
  readonly showNewPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required]],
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

  toggleVisibility(field: PasswordField): void {
    const visible = {
      current: this.showCurrentPassword,
      new: this.showNewPassword,
      confirm: this.showConfirmPassword,
    }[field];
    visible.update((value) => !value);
  }

  /** Leave without changing the password: end the session and go back to sign in. */
  signOut(): void {
    this.authService.logout().subscribe({
      complete: () => this.router.navigate(['/auth/login']),
    });
  }

  submit(): void {
    if (this.passwordForm.invalid || this.loading()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService
      .changePassword(this.passwordForm.getRawValue())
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

          // Sign in again with the new password: end this session (the refresh cookie too),
          // then go to the login page, which says the password was changed.
          this.successMessage.set('Password updated. Taking you to sign in…');
          this.authService.logout().subscribe({
            complete: () =>
              this.router.navigate(['/auth/login'], { queryParams: { password: 'changed' } }),
          });
        },
        error: (error) => {
          this.errorMessage.set(
            error instanceof TimeoutError
              ? 'The server is taking too long to respond. Please try again.'
              : apiErrorMessage(error, 'Unable to update password. Please try again.'),
          );
        },
      });
  }
}
