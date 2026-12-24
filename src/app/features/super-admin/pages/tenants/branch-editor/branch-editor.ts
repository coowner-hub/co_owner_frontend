import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder } from '@angular/forms';

import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { toAmount } from '../../../../../shared/utils/money';
import { Plan } from '../../../models/plan.model';
import { BranchCard, UpdateBranchRequest } from '../../../models/tenant.model';
import { TenantsService } from '../../../services/tenants.service';
import { BranchFields } from '../branch-fields/branch-fields';
import { SubscriptionFields } from '../subscription-fields/subscription-fields';
import { branchForm, subscriptionForm, toBranchFields, toSubscriptionInput } from '../tenant-forms';

type BranchValues = ReturnType<ReturnType<typeof branchForm>['getRawValue']>;

/** Adds a branch to a tenant (with how it's billed), or edits a branch's details. */
@Component({
  selector: 'app-branch-editor',
  standalone: true,
  imports: [BranchFields, SubscriptionFields],
  templateUrl: './branch-editor.html',
  styleUrl: './branch-editor.css',
})
export class BranchEditor implements OnInit {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantsApi = inject(TenantsService);

  readonly adminId = input.required<string>();
  /** The branch to edit; `null` adds a new one. */
  readonly branch = input<BranchCard | null>(null);
  readonly plans = input<Plan[]>([]);
  readonly trialAvailable = input(false);
  readonly closed = output<void>();
  readonly done = output<string>();

  readonly activePlans = computed(() => this.plans().filter((p) => p.isActive));
  readonly isEdit = computed(() => !!this.branch());

  readonly form = branchForm(this.fb, false);
  readonly subscription = subscriptionForm(this.fb);

  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly submitted = signal(false);
  readonly error = signal('');
  readonly fieldErrors = signal<Record<string, string>>({});

  ngOnInit(): void {
    const branch = this.branch();
    if (!branch) {
      this.subscription.controls.mode.setValue(this.trialAvailable() ? 'TRIAL' : 'PLAN');
      return;
    }
    // The list only has name, code and city; the full address comes from the branch detail.
    this.form.reset({
      ...this.form.getRawValue(),
      branchName: branch.name,
      branchCode: branch.code,
      city: branch.city ?? '',
    });
    this.loading.set(true);
    this.tenantsApi.branch(branch.id).subscribe({
      next: (data) => {
        this.form.reset(branchValues(data, this.form.getRawValue()));
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Couldn’t load this branch’s address.'));
      },
    });
  }

  submit(): void {
    this.submitted.set(true);
    this.error.set('');
    this.fieldErrors.set({});
    if (this.form.invalid || (!this.isEdit() && this.subscription.invalid)) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.busy()) return;

    const branch = this.branch();
    this.busy.set(true);
    const request = branch
      ? this.tenantsApi.updateBranch(branch.id, this.changes())
      : this.tenantsApi.addBranch(this.adminId(), {
          ...toBranchFields(this.form),
          ...toSubscriptionInput(this.subscription, this.selectedPrice() === 0),
        });
    const name = this.form.controls.branchName.value.trim();

    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.done.emit(branch ? `${name} saved` : `${name} added`);
      },
      error: (err) => {
        this.busy.set(false);
        this.fieldErrors.set(apiFieldErrors(err));
        this.error.set(
          apiErrorMessage(err, branch ? 'Couldn’t save this branch.' : 'Couldn’t add this branch.'),
        );
      },
    });
  }

  /** Only the fields that were changed; a cleared optional field is sent as `null`. */
  private changes(): UpdateBranchRequest {
    const body: Record<string, string | null> = {};
    for (const [key, control] of Object.entries(this.form.controls)) {
      if (!control.dirty) continue;
      const value = control.value.trim();
      if (key === 'branchName' || key === 'branchCode') {
        body[key] = key === 'branchCode' ? value.toUpperCase() : value;
      } else {
        body[key] = value || null;
      }
    }
    return body as UpdateBranchRequest;
  }

  private selectedPrice(): number {
    const { planCode, billingCycle } = this.subscription.getRawValue();
    const plan = this.activePlans().find((p) => p.code === planCode);
    if (!plan) return 0;
    return toAmount(billingCycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice);
  }
}

/**
 * Reads the form values out of the branch detail, whose shape the API doesn't fix: the fields may
 * sit on the root or under `branch`, named like the request (`branchName`) or the model (`name`).
 */
export function branchValues(data: Record<string, unknown>, fallback: BranchValues): BranchValues {
  const source = (
    data['branch'] && typeof data['branch'] === 'object' ? data['branch'] : data
  ) as Record<string, unknown>;
  const text = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = source[key];
      if (typeof value === 'string') return value;
    }
    return undefined;
  };
  return {
    branchName: text('branchName', 'name') ?? fallback.branchName,
    branchCode: text('branchCode', 'code') ?? fallback.branchCode,
    addressLine: text('addressLine', 'address') ?? fallback.addressLine,
    area: text('area') ?? fallback.area,
    city: text('city') ?? fallback.city,
    state: text('state') ?? fallback.state,
    pincode: text('pincode') ?? fallback.pincode,
    branchPhone: text('branchPhone', 'phone') ?? fallback.branchPhone,
    branchGstin: text('branchGstin', 'gstin') ?? fallback.branchGstin,
  };
}
