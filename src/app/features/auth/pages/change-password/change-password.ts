
import { Component, inject } from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
  AbstractControl,
  ValidationErrors
} from '@angular/forms';

import { Router } from '@angular/router';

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
  selector: 'app-change-password',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './change-password.html',
  styleUrl: './change-password.css'
})
export class ChangePassword {

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  loading = false;
  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  errorMessage = '';
  successMessage = '';

  passwordForm = this.fb.nonNullable.group({

    currentPassword: [
      '',
      [Validators.required]
    ],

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

  toggleVisibility(field: string): void {

    if (field === 'current') {
      this.showCurrentPassword = !this.showCurrentPassword;
    }

    if (field === 'new') {
      this.showNewPassword = !this.showNewPassword;
    }

    if (field === 'confirm') {
      this.showConfirmPassword = !this.showConfirmPassword;
    }
  }

  submit(): void {

    if (this.passwordForm.invalid || this.loading) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const payload = this.passwordForm.getRawValue();

    this.authService.changePassword(payload)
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

          this.authService.completePasswordChange();

          this.successMessage =
            'Password updated successfully.';

          const role = this.authService.currentUser?.role;

          const routes: Record<string, string> = {
            SUPER_ADMIN: '/super-admin/dashboard',
            ADMIN: '/admin/dashboard',
            MANAGER: '/manager/dashboard',
            EMPLOYEE: '/employee/dashboard'
          };

          const destination = role ? routes[role] : null;

          if (!destination) {
            this.authService.clearSession();
            this.router.navigate(['/auth/login']);
            return;
          }

          this.router.navigateByUrl(destination);
        },

        error: error => {

          this.errorMessage =
            error.error?.message ||
            'Unable to update password. Please try again.';
        }
      });
  }
}
