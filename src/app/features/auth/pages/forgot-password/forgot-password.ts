import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TimeoutError, finalize, timeout } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { AuthShowcase } from '../../components/auth-showcase/auth-showcase';

/** The API sends the e-mail before replying, so allow it a little longer than login. */
const REQUEST_TIMEOUT_MS = 30000;

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShowcase],
  templateUrl: './forgot-password.html',
  // Shares the sign-in page's layout and theme.
  styleUrls: ['../login/login.css', './forgot-password.css'],
})
export class ForgotPassword {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);

  // Signals, not plain fields: the app is zoneless, so a plain field set inside
  // an HTTP callback does not re-render until some unrelated event happens.
  readonly currentYear = new Date().getFullYear();
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  forgotForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
  });

  submit(): void {
    if (this.forgotForm.invalid || this.loading()) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    const email = this.forgotForm.getRawValue().email.trim();

    this.authService
      .forgotPassword({ email })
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
          this.successMessage.set(
            response.message ||
              'If your account is eligible, you will receive a password reset email shortly.',
          );
        },
        error: (error) => {
          this.errorMessage.set(
            error instanceof TimeoutError
              ? 'The server is taking too long to respond. Check your inbox, then try again if no email arrived.'
              : apiErrorMessage(error, 'Unable to process your request. Please try again.'),
          );
        },
      });
  }
}
