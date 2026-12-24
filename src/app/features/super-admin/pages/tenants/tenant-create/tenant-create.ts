import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { toAmount } from '../../../../../shared/utils/money';
import { STRONG_PASSWORD, generatePassword } from '../../../../../shared/utils/password';
import { Industry } from '../../../models/industry.model';
import { Plan } from '../../../models/plan.model';
import { TenantsService } from '../../../services/tenants.service';
import { BranchFields } from '../branch-fields/branch-fields';
import { SubscriptionFields } from '../subscription-fields/subscription-fields';
import {
  GSTIN_MAX,
  PHONE,
  branchForm,
  subscriptionForm,
  toBranchFields,
  toSubscriptionInput,
} from '../tenant-forms';

export interface CreatedTenant {
  /** The new tenant's ID, when the API's reply includes it. */
  id: string | null;
  name: string;
  email: string;
  password: string;
}

/** "Add tenant": the owner's account, their business, the first branch and how it's billed. */
@Component({
  selector: 'app-tenant-create',
  standalone: true,
  imports: [ReactiveFormsModule, BranchFields, SubscriptionFields],
  templateUrl: './tenant-create.html',
  styleUrl: './tenant-create.css',
})
export class TenantCreate {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantsApi = inject(TenantsService);

  readonly industries = input<Industry[]>([]);
  readonly plans = input<Plan[]>([]);
  readonly closed = output<void>();
  /** Fires once the tenant exists, so the list can reload. */
  readonly created = output<CreatedTenant>();
  readonly openTenant = output<string>();

  readonly activeIndustries = computed(() => this.industries().filter((i) => i.isActive));
  readonly activePlans = computed(() => this.plans().filter((p) => p.isActive));

  readonly busy = signal(false);
  readonly submitted = signal(false);
  readonly formError = signal('');
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly result = signal<CreatedTenant | null>(null);
  readonly copied = signal(false);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
    initialPassword: [
      generatePassword(),
      [Validators.required, Validators.pattern(STRONG_PASSWORD)],
    ],
    businessName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    businessType: ['', [Validators.required]],
    gstin: ['', [Validators.maxLength(GSTIN_MAX)]],
  });
  readonly branch = branchForm(this.fb, true);
  readonly subscription = subscriptionForm(this.fb);

  constructor() {
    this.branch.patchValue({ branchName: 'Main branch', branchCode: 'MAIN' });
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  regeneratePassword(): void {
    this.form.controls.initialPassword.setValue(generatePassword());
  }

  submit(): void {
    this.submitted.set(true);
    this.formError.set('');
    this.fieldErrors.set({});
    if (this.form.invalid || this.branch.invalid || this.subscription.invalid) {
      this.form.markAllAsTouched();
      this.branch.markAllAsTouched();
      this.formError.set('Some details are missing or not valid. Check the highlighted fields.');
      return;
    }
    if (this.busy()) return;

    const owner = this.form.getRawValue();
    const plan = this.activePlans().find(
      (p) => p.code === this.subscription.controls.planCode.value,
    );
    const cycle = this.subscription.controls.billingCycle.value;
    const price = plan ? toAmount(cycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice) : 0;

    this.busy.set(true);
    this.tenantsApi
      .create({
        name: owner.name.trim(),
        email: owner.email.trim().toLowerCase(),
        phone: owner.phone.trim(),
        initialPassword: owner.initialPassword,
        businessName: owner.businessName.trim(),
        businessType: owner.businessType,
        ...(owner.gstin.trim() ? { gstin: owner.gstin.trim().toUpperCase() } : {}),
        ...toBranchFields(this.branch),
        ...toSubscriptionInput(this.subscription, price === 0),
      })
      .subscribe({
        next: (data) => {
          this.busy.set(false);
          const created: CreatedTenant = {
            id: createdId(data),
            name: owner.businessName.trim(),
            email: owner.email.trim().toLowerCase(),
            password: owner.initialPassword,
          };
          this.result.set(created);
          this.created.emit(created);
        },
        error: (err) => {
          this.busy.set(false);
          this.fieldErrors.set(apiFieldErrors(err));
          this.formError.set(apiErrorMessage(err, 'Couldn’t create this tenant.'));
        },
      });
  }

  copyPassword(password: string): void {
    navigator.clipboard?.writeText(password).then(
      () => this.copied.set(true),
      () => this.copied.set(false),
    );
  }
}

/** The API's create reply isn't typed; the tenant ID is on the root or under `admin`/`user`. */
export function createdId(data: Record<string, unknown> | null | undefined): string | null {
  if (!data) return null;
  for (const key of ['admin', 'user', 'tenant']) {
    const nested = data[key] as { id?: unknown } | undefined;
    if (nested && typeof nested.id === 'string') return nested.id;
  }
  return typeof data['id'] === 'string' ? (data['id'] as string) : null;
}
