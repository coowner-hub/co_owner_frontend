import {
  AbstractControl,
  FormGroup,
  NonNullableFormBuilder,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import {
  BillingCycle,
  BranchFields,
  BranchSubscriptionInput,
  PaymentMethod,
} from '../../models/tenant.model';

/** The API's rules for these fields, shared by "Add tenant", "Add branch" and the edit forms. */
export const PHONE = /^\+?\d{10,15}$/;
export const BRANCH_CODE = /^[A-Za-z0-9_-]+$/;
export const GSTIN_MAX = 15;

export type BranchForm = ReturnType<typeof branchForm>;
export type SubscriptionForm = ReturnType<typeof subscriptionForm>;

/** Branch name, code and address. `requireAddress` matches "Add tenant", where they're required. */
export function branchForm(fb: NonNullableFormBuilder, requireAddress: boolean) {
  const req = requireAddress ? [Validators.required] : [];
  return fb.group({
    branchName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    branchCode: [
      '',
      [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(20),
        Validators.pattern(BRANCH_CODE),
      ],
    ],
    addressLine: ['', [...req, Validators.minLength(3), Validators.maxLength(255)]],
    area: ['', [Validators.maxLength(100)]],
    city: ['', [...req, Validators.minLength(2), Validators.maxLength(100)]],
    state: ['', [...req, Validators.minLength(2), Validators.maxLength(100)]],
    pincode: ['', [...req, Validators.minLength(4), Validators.maxLength(10)]],
    branchPhone: ['', [Validators.pattern(PHONE)]],
    branchGstin: ['', [Validators.maxLength(GSTIN_MAX)]],
  });
}

/**
 * How a new branch starts. `mode`: TRIAL (the tenant's one free trial) or PLAN.
 * For a paid plan the payment is either already received (SUCCESS) or waits for verification.
 */
export function subscriptionForm(fb: NonNullableFormBuilder) {
  return fb.group(
    {
      mode: ['PLAN' as 'TRIAL' | 'PLAN'],
      planCode: [''],
      billingCycle: ['MONTHLY' as BillingCycle],
      paymentStatus: ['SUCCESS' as 'SUCCESS' | 'PENDING'],
      paymentMethod: ['UPI' as PaymentMethod],
      referenceNo: ['', [Validators.maxLength(150)]],
    },
    { validators: planChosen },
  );
}

/** A plan must be picked unless the branch starts on the free trial. */
function planChosen(group: AbstractControl): ValidationErrors | null {
  const { mode, planCode } = group.value as { mode?: string; planCode?: string };
  return mode === 'PLAN' && !planCode ? { planRequired: true } : null;
}

/** Only the fields with a value, trimmed (the API rejects empty strings on most of them). */
export function toBranchFields(form: FormGroup<BranchForm['controls']>): BranchFields {
  const raw = form.getRawValue();
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const trimmed = value.trim();
    if (trimmed) out[key] = key === 'branchCode' ? trimmed.toUpperCase() : trimmed;
  }
  return out as unknown as BranchFields;
}

/**
 * The subscription part of the request. `isFree` is true for a plan priced 0,
 * which takes no payment fields.
 */
export function toSubscriptionInput(
  form: FormGroup<SubscriptionForm['controls']>,
  isFree: boolean,
): BranchSubscriptionInput {
  const raw = form.getRawValue();
  if (raw.mode === 'TRIAL') return { startTrial: true };
  const input: BranchSubscriptionInput = {
    startTrial: false,
    planCode: raw.planCode,
    billingCycle: raw.billingCycle,
  };
  if (!isFree) {
    input.paymentStatus = raw.paymentStatus;
    input.paymentMethod = raw.paymentMethod;
    input.referenceNo = raw.referenceNo.trim() || null;
  }
  return input;
}
