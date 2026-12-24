import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, Subject, catchError, debounceTime, map, of, switchMap, tap } from 'rxjs';

import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { formatDate } from '../../../../../shared/utils/date-format';
import { formatMoney, toAmount } from '../../../../../shared/utils/money';
import { Plan } from '../../../models/plan.model';
import {
  BillingCycle,
  BranchCard,
  CHANGE_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  PlanQuote,
} from '../../../models/tenant.model';
import { TenantsService } from '../../../services/tenants.service';

export type SubscriptionAction = 'change' | 'renew' | 'extend' | 'cancel';

const TITLES: Record<SubscriptionAction, string> = {
  change: 'Change plan',
  renew: 'Renew',
  extend: 'Extend trial',
  cancel: 'Cancel subscription',
};

/** One branch's plan actions: change (with a live quote), renew, extend a trial, cancel. */
@Component({
  selector: 'app-subscription-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, NgTemplateOutlet],
  templateUrl: './subscription-dialog.html',
  styleUrl: './subscription-dialog.css',
})
export class SubscriptionDialog implements OnInit {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly tenantsApi = inject(TenantsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly branch = input.required<BranchCard>();
  readonly action = input.required<SubscriptionAction>();
  readonly plans = input<Plan[]>([]);
  readonly closed = output<void>();
  /** Fires with a message for the toast once the API has made the change. */
  readonly done = output<string>();

  readonly formatMoney = formatMoney;
  readonly toAmount = toAmount;
  readonly formatDate = formatDate;
  readonly changeLabels = CHANGE_TYPE_LABELS;
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  readonly methods = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];

  readonly title = computed(() => TITLES[this.action()]);
  readonly activePlans = computed(() => this.plans().filter((p) => p.isActive));
  readonly current = computed(() => this.branch().subscription.current);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly changeForm = this.fb.group({
    planCode: ['', Validators.required],
    billingCycle: ['MONTHLY' as BillingCycle],
    /** '' = the API's default for this kind of change. */
    applyAt: ['' as '' | 'NOW' | 'PERIOD_END'],
  });

  readonly paymentForm = this.fb.group({
    paymentStatus: ['SUCCESS' as 'SUCCESS' | 'PENDING'],
    paymentMethod: ['UPI' as PaymentMethod],
    referenceNo: ['', Validators.maxLength(150)],
  });

  readonly extendForm = this.fb.group({
    days: [7, [Validators.required, Validators.min(1), Validators.max(60)]],
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
  });

  readonly cancelForm = this.fb.group({
    when: ['PERIOD_END' as 'NOW' | 'PERIOD_END'],
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
  });

  // ---------- Quote ----------

  readonly quote = signal<PlanQuote | null>(null);
  readonly quoteLoading = signal(false);
  readonly quoteError = signal('');
  private readonly quoteRequests = new Subject<void>();

  ngOnInit(): void {
    const current = this.current();
    if (this.action() !== 'change') return;

    this.changeForm.patchValue({
      planCode: current?.plan?.code ?? '',
      billingCycle: current && current.billingCycle !== 'TRIAL' ? current.billingCycle : 'MONTHLY',
    });
    this.quoteRequests
      .pipe(
        debounceTime(150),
        tap(() => {
          this.quoteLoading.set(true);
          this.quoteError.set('');
        }),
        switchMap(() => this.fetchQuote()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((quote) => {
        this.quote.set(quote);
        this.quoteLoading.set(false);
      });
    this.changeForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.quoteRequests.next());
    this.quoteRequests.next();
  }

  private fetchQuote(): Observable<PlanQuote | null> {
    const { planCode, billingCycle, applyAt } = this.changeForm.getRawValue();
    if (!planCode) return of(null);
    return this.tenantsApi
      .quote(this.branch().id, { planCode, billingCycle, ...(applyAt ? { applyAt } : {}) })
      .pipe(
        catchError((err) => {
          this.quoteError.set(apiErrorMessage(err, 'Couldn’t work out the price for this change.'));
          return of(null);
        }),
      );
  }

  selectedPlan(): Plan | null {
    const code = this.changeForm.controls.planCode.value;
    return this.activePlans().find((p) => p.code === code) ?? null;
  }

  onPlanChange(): void {
    if (this.selectedPlan()?.yearlyPrice === null) {
      this.changeForm.controls.billingCycle.setValue('MONTHLY');
    }
  }

  /** The change takes money now, so the payment fields are needed. */
  paymentDue(): boolean {
    const quote = this.quote();
    return !!quote && quote.applyAt === 'NOW' && toAmount(quote.totalDue) > 0;
  }

  // ---------- Renew ----------

  /** The plan the renewal uses: the scheduled one if any, else the current one. */
  renewPlan(): { name: string; price: number; cycle: BillingCycle } | null {
    const current = this.current();
    if (!current) return null;
    const ref = current.scheduledPlan ?? current.plan;
    const cycle: BillingCycle =
      current.scheduledBillingCycle ??
      (current.billingCycle === 'TRIAL' ? 'MONTHLY' : current.billingCycle);
    const plan = this.plans().find((p) => p.code === ref?.code);
    const price = plan ? toAmount(cycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice) : 0;
    return { name: ref?.name ?? 'Current plan', price, cycle };
  }

  // ---------- Submit ----------

  submit(): void {
    if (this.busy()) return;
    this.error.set('');
    this.fieldErrors.set({});
    const branchId = this.branch().id;
    let request: Observable<string>;

    switch (this.action()) {
      case 'change': {
        const quote = this.quote();
        if (this.changeForm.invalid || !quote) {
          this.error.set(this.quoteError() || 'Choose a plan and wait for the price to load.');
          return;
        }
        const { planCode, billingCycle, applyAt } = this.changeForm.getRawValue();
        const planName = quote.newPlan?.name ?? planCode;
        request = this.tenantsApi
          .changePlan(branchId, {
            planCode,
            billingCycle,
            ...(applyAt ? { applyAt } : {}),
            ...(this.paymentDue() ? this.payment() : {}),
          })
          .pipe(
            map((res) =>
              res?.outcome === 'SCHEDULED'
                ? `${planName} starts on ${formatDate(quote.startsAt)}`
                : res?.outcome === 'PAYMENT_PENDING'
                  ? `Change to ${planName} is waiting for the payment to be verified`
                  : `${this.branch().name} is now on ${planName}`,
            ),
          );
        break;
      }
      case 'renew':
        if (this.paymentForm.invalid) return;
        request = this.tenantsApi
          .renew(branchId, this.payment())
          .pipe(map(() => `${this.branch().name} renewed`));
        break;
      case 'extend': {
        if (this.extendForm.invalid) {
          this.extendForm.markAllAsTouched();
          return;
        }
        const { days, reason } = this.extendForm.getRawValue();
        request = this.tenantsApi
          .extendTrial(branchId, Number(days), reason.trim())
          .pipe(map(() => `Trial extended by ${days} day${Number(days) === 1 ? '' : 's'}`));
        break;
      }
      case 'cancel': {
        if (this.cancelForm.invalid) {
          this.cancelForm.markAllAsTouched();
          return;
        }
        const { when, reason } = this.cancelForm.getRawValue();
        request = this.tenantsApi
          .cancel(branchId, when, reason.trim())
          .pipe(
            map(() =>
              when === 'NOW'
                ? `${this.branch().name}'s subscription ended`
                : `${this.branch().name} cancels at the end of the period`,
            ),
          );
        break;
      }
    }

    this.busy.set(true);
    request.subscribe({
      next: (message) => {
        this.busy.set(false);
        this.done.emit(message);
      },
      error: (err) => {
        this.busy.set(false);
        this.fieldErrors.set(apiFieldErrors(err));
        this.error.set(apiErrorMessage(err, 'Couldn’t make this change.'));
      },
    });
  }

  private payment() {
    const { paymentStatus, paymentMethod, referenceNo } = this.paymentForm.getRawValue();
    return { paymentStatus, paymentMethod, referenceNo: referenceNo.trim() || null };
  }

  invalid(form: 'extend' | 'cancel', name: string): boolean {
    const group: AbstractControl = form === 'extend' ? this.extendForm : this.cancelForm;
    const control = group.get(name);
    return !!control && control.invalid && control.touched;
  }
}
