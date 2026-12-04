
import { Component, inject } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [ReactiveFormsModule,RouterLink],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding.css'
})
export class Onboarding {

  private fb = inject(FormBuilder);

  onboardingForm = this.fb.group({
    ownerName: ['', [
      Validators.required,
      Validators.minLength(3)
    ]],

    salonName: ['', [
      Validators.required,
      Validators.minLength(2)
    ]],

    email: ['', [
      Validators.required,
      Validators.email
    ]],

    phone: ['', [
      Validators.required,
      Validators.pattern(/^[0-9+()\-\s]{8,20}$/)
    ]],

    studioSize: ['', Validators.required],

    notes: ['']
  });

  onSubmit(): void {

    if (this.onboardingForm.invalid) {
      this.onboardingForm.markAllAsTouched();
      return;
    }

    const onboardingData = this.onboardingForm.getRawValue();

    console.log('Salon Onboarding Data:', onboardingData);

    // Connect onboarding API here later.
  }

}
