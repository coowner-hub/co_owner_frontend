
import { Component, inject } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink
  ],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css'
})
export class ForgotPassword {

  private fb = inject(FormBuilder);

  emailSent = false;

  forgotPasswordForm = this.fb.group({

    email: ['', [
      Validators.required,
      Validators.email
    ]]

  });

  onSubmit(): void {

    if (this.forgotPasswordForm.invalid) {
      this.forgotPasswordForm.markAllAsTouched();
      return;
    }

    const email = this.forgotPasswordForm.getRawValue().email;

    console.log('Password Reset Email:', email);

    // Connect forgot password API here.

    this.emailSent = true;

  }

  resetForm(): void {
    this.emailSent = false;
    this.forgotPasswordForm.reset();
  }

}
