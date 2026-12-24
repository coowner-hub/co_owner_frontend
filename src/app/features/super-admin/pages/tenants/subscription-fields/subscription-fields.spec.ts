import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';

import { plan } from '../tenant-fixtures';
import { subscriptionForm, toSubscriptionInput } from '../tenant-forms';
import { SubscriptionFields } from './subscription-fields';

describe('SubscriptionFields', () => {
  async function setup() {
    TestBed.configureTestingModule({ imports: [SubscriptionFields] });
    const form = subscriptionForm(TestBed.inject(FormBuilder).nonNullable);
    const fixture = TestBed.createComponent(SubscriptionFields);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('plans', [
      plan(),
      plan({ id: 'pln_0', code: 'FREE', name: 'Free', monthlyPrice: '0', yearlyPrice: null }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, form };
  }

  it('shows payment fields for a paid plan and none for a free one', async () => {
    const { fixture, form } = await setup();
    form.controls.planCode.setValue('GROWTH');
    fixture.componentRef.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Already received');

    form.controls.billingCycle.setValue('YEARLY');
    form.controls.planCode.setValue('FREE');
    fixture.componentInstance.onPlanChange();
    fixture.componentRef.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(form.controls.billingCycle.value).toBe('MONTHLY');
    expect(fixture.nativeElement.textContent).toContain('This plan is free');
  });

  it('builds the subscription part of the request', () => {
    const form = subscriptionForm(new FormBuilder().nonNullable);
    form.patchValue({ planCode: 'GROWTH', paymentStatus: 'PENDING', paymentMethod: 'CASH' });
    expect(toSubscriptionInput(form, false)).toEqual({
      startTrial: false,
      planCode: 'GROWTH',
      billingCycle: 'MONTHLY',
      paymentStatus: 'PENDING',
      paymentMethod: 'CASH',
      referenceNo: null,
    });
    expect(toSubscriptionInput(form, true)).toEqual({
      startTrial: false,
      planCode: 'GROWTH',
      billingCycle: 'MONTHLY',
    });
    form.patchValue({ mode: 'TRIAL' });
    expect(toSubscriptionInput(form, false)).toEqual({ startTrial: true });
  });
});
