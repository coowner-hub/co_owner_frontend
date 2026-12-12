
import { Component, inject } from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import { RouterLink } from '@angular/router';

import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css'
})
export class ForgotPassword {

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);

  loading = false;
  errorMessage = '';
  successMessage = '';

  forgotForm = this.fb.nonNullable.group({
    email: [
      '',
      [Validators.required, Validators.email]
    ]
  });

  submit(): void {

    if (this.forgotForm.invalid || this.loading) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const payload = this.forgotForm.getRawValue();

    this.authService.forgotPassword(payload)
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

          this.successMessage =
            response.message ||
            'If your account is eligible, you will receive a password reset email shortly.';
        },

        error: error => {

          this.errorMessage =
            error.error?.message ||
            'Unable to process your request. Please try again.';
        }

      });
  }
}
