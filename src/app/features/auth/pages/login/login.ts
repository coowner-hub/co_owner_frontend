
import { Component, inject } from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import { Router, RouterLink } from '@angular/router';

import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule,RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  showPassword = false;
  loading = false;
  errorMessage = '';

  loginForm = this.fb.nonNullable.group({
    email: [
      '',
      [Validators.required, Validators.email]
    ],
    password: [
      '',
      [Validators.required, Validators.minLength(8)]
    ]
  });

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  submit(): void {

    if (this.loginForm.invalid || this.loading) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    const payload = this.loginForm.getRawValue();

    this.authService.login(payload)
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

          const user = response.data.user;

          if (user.status !== 'ACTIVE') {
            this.authService.clearSession();
            this.errorMessage = 'Your account is not active.';
            return;
          }

          if (user.mustChangePassword) {
            this.router.navigate([
              '/auth/change-password'
            ]);
            return;
          }

          this.navigateByRole(user.role);
        },

        error: error => {

          this.errorMessage =
            error.error?.message ||
            'Unable to login. Please check your credentials.';
        }
      });
  }

  private navigateByRole(role: string): void {

    const dashboardRoutes: Record<string, string> = {

      SUPER_ADMIN: '/super-admin/dashboard',

      ADMIN: '/admin/dashboard',

      MANAGER: '/manager/dashboard',

      EMPLOYEE: '/employee/dashboard'
    };

    const route = dashboardRoutes[role];

    if (!route) {
      this.authService.clearSession();
      this.errorMessage = 'Invalid user role.';
      return;
    }

    this.router.navigateByUrl(route);
  }
}
