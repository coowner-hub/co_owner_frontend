
import { Component, inject } from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
  AbstractControl,
  ValidationErrors
} from '@angular/forms';

import {
  ActivatedRoute,
  Router,
  RouterLink
} from '@angular/router';

import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';

function passwordMatchValidator(
  control: AbstractControl
): ValidationErrors | null {

  const password = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!confirmPassword) {
    return null;
  }

  return password === confirmPassword
    ? null
    : { passwordMismatch: true };
}

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.css'
})
export class ResetPassword {

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  loading = false;

  showNewPassword = false;
  showConfirmPassword = false;

  errorMessage = '';
  successMessage = '';

  token = '';

  resetForm = this.fb.nonNullable.group({

    newPassword: [
      '',
      [
        Validators.required,
        Validators.minLength(8),
        Validators.pattern(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/
        )
      ]
    ],

    confirmPassword: [
      '',
      [Validators.required]
    ]

  }, {
    validators: passwordMatchValidator
  });

  constructor() {

    this.token =
      this.route.snapshot.queryParamMap.get('token') || '';

    if (!this.token) {
      this.errorMessage =
        'Invalid password reset link. Please request a new link.';
    }
  }

  togglePassword(field: 'new' | 'confirm'): void {

    if (field === 'new') {
      this.showNewPassword = !this.showNewPassword;
    } else {
      this.showConfirmPassword = !this.showConfirmPassword;
    }
  }

  submit(): void {

    if (!this.token) {
      this.errorMessage = 'Reset token is missing.';
      return;
    }

    if (this.resetForm.invalid || this.loading) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const payload = {
      token: this.token,
      ...this.resetForm.getRawValue()
    };

    this.authService.resetPassword(payload)
      .pipe(
        finalize(() => {
          this.loading = false;
        })
      )
      .subscribe({

        next: response => {

          if (!response.success) {
            this.errorMessage = response.message;
            return;
          }

          // Clear Angular access token and user state.
          this.authService.clearSession();

          this.successMessage =
            'Your password has been reset successfully.';

          this.resetForm.reset();

          setTimeout(() => {
            this.router.navigate(['/auth/login']);
          }, 1500);
        },

        error: error => {

          this.errorMessage =
            error.error?.message ||
            'Password reset failed. Your reset link may have expired.';
        }

      });
  }
}
