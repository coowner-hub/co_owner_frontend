import { Component, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';

import { formatMoney, toAmount } from '../../../../../shared/utils/money';
import { Plan } from '../../../models/plan.model';
import { PAYMENT_METHOD_LABELS, PaymentMethod } from '../../../models/tenant.model';
import { SubscriptionForm } from '../tenant-forms';

/** "Free trial or plan", the plan and cycle, and how it's paid, for a new branch. */
@Component({
  selector: 'app-subscription-fields',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './subscription-fields.html',
  styleUrl: './subscription-fields.css',
})
export class SubscriptionFields {
  readonly form = input.required<FormGroup<SubscriptionForm['controls']>>();
  /** Active plans to choose from. */
  readonly plans = input<Plan[]>([]);
  /** Each tenant gets one free trial. */
  readonly trialAvailable = input(true);
  readonly submitted = input(false);
  readonly errors = input<Record<string, string>>({});

  readonly methodLabels = PAYMENT_METHOD_LABELS;
  readonly methods = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];
  readonly formatMoney = formatMoney;

  selectedPlan(): Plan | null {
    const code = this.form().controls.planCode.value;
    return this.plans().find((p) => p.code === code) ?? null;
  }

  /** Price of the chosen plan and cycle; 0 for a free plan. */
  price(): number {
    const plan = this.selectedPlan();
    if (!plan) return 0;
    return this.form().controls.billingCycle.value === 'YEARLY'
      ? toAmount(plan.yearlyPrice)
      : toAmount(plan.monthlyPrice);
  }

  isTrial(): boolean {
    return this.form().controls.mode.value === 'TRIAL';
  }

  /** Switching to a plan without yearly pricing falls back to monthly. */
  onPlanChange(): void {
    const plan = this.selectedPlan();
    if (plan && plan.yearlyPrice === null) {
      this.form().controls.billingCycle.setValue('MONTHLY');
    }
  }

  planMissing(): boolean {
    return this.submitted() && !!this.form().errors?.['planRequired'];
  }
}
