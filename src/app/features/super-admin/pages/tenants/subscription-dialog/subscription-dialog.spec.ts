import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { PlanQuote } from '../../../models/tenant.model';
import { branchCard, plan, subscription } from '../tenant-fixtures';
import { SubscriptionAction, SubscriptionDialog } from './subscription-dialog';

const sub = `${environment.apiUrl}/super-admin/tenants/branches/br_1/subscription`;

function quote(overrides: Partial<PlanQuote> = {}): PlanQuote {
  return {
    changeType: 'UPGRADE',
    applyAt: 'NOW',
    defaultApplyAt: 'NOW',
    current: null,
    newPlan: { code: 'PRO', name: 'Pro' },
    billingCycle: 'MONTHLY',
    price: '4999.00',
    prorationCredit: '1000.00',
    amountDue: '3999.00',
    tax: {
      type: 'CGST_SGST',
      rate: '18',
      cgst: '359.91',
      sgst: '359.91',
      igst: '0',
      amount: '719.82',
    },
    totalDue: '4718.82',
    pastDue: null,
    startsAt: '2026-12-22T00:00:00Z',
    endsAt: '2027-01-22T00:00:00Z',
    ...overrides,
  };
}

describe('SubscriptionDialog', () => {
  let http: HttpTestingController;

  async function setup(action: SubscriptionAction, branch = branchCard()) {
    TestBed.configureTestingModule({
      imports: [SubscriptionDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SubscriptionDialog);
    fixture.componentRef.setInput('branch', branch);
    fixture.componentRef.setInput('action', action);
    fixture.componentRef.setInput('plans', [
      plan(),
      plan({ id: 'pln_3', code: 'PRO', name: 'Pro', monthlyPrice: '4999.00' }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  /** The quote waits 150 ms after the last change. */
  async function nextQuote(fixture: { whenStable(): Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await fixture.whenStable();
  }

  afterEach(() => http.verify());

  it('quotes the change and sends the payment when money is due now', async () => {
    const fixture = await setup('change');
    const c = fixture.componentInstance;
    await nextQuote(fixture);
    http
      .expectOne((r) => r.url === `${sub}/quote`)
      .flush({ success: true, message: '', data: quote({ changeType: 'RENEWAL', totalDue: '0' }) });

    c.changeForm.controls.planCode.setValue('PRO');
    await nextQuote(fixture);
    const quoteReq = http.expectOne((r) => r.url === `${sub}/quote`);
    expect(quoteReq.request.params.get('planCode')).toBe('PRO');
    expect(quoteReq.request.params.get('billingCycle')).toBe('MONTHLY');
    expect(quoteReq.request.params.has('applyAt')).toBe(false);
    quoteReq.flush({ success: true, message: '', data: quote() });
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Upgrade');
    expect(text).toContain('−₹1,000');
    expect(text).toContain('₹4,718.82');
    expect(c.paymentDue()).toBe(true);

    c.paymentForm.patchValue({ paymentMethod: 'BANK_TRANSFER', referenceNo: ' NEFT123 ' });
    const done = vi.fn();
    c.done.subscribe(done);
    c.submit();
    const req = http.expectOne(`${sub}/change`);
    expect(req.request.body).toEqual({
      planCode: 'PRO',
      billingCycle: 'MONTHLY',
      paymentStatus: 'SUCCESS',
      paymentMethod: 'BANK_TRANSFER',
      referenceNo: 'NEFT123',
    });
    req.flush({ success: true, message: '', data: { outcome: 'ACTIVATED' } });
    expect(done).toHaveBeenCalledWith('Main branch is now on Pro');
  });

  it('sends no payment for a change scheduled for the period end', async () => {
    const fixture = await setup('change');
    const c = fixture.componentInstance;
    await nextQuote(fixture);
    http
      .expectOne((r) => r.url === `${sub}/quote`)
      .flush({
        success: true,
        message: '',
        data: quote({
          changeType: 'DOWNGRADE',
          applyAt: 'PERIOD_END',
          defaultApplyAt: 'PERIOD_END',
          totalDue: '0',
        }),
      });
    expect(c.paymentDue()).toBe(false);

    const done = vi.fn();
    c.done.subscribe(done);
    c.submit();
    const req = http.expectOne(`${sub}/change`);
    expect(req.request.body).toEqual({ planCode: 'GROWTH', billingCycle: 'MONTHLY' });
    req.flush({ success: true, message: '', data: { outcome: 'SCHEDULED' } });
    expect(done).toHaveBeenCalledWith('Pro starts on 22 Dec 2026');
  });

  it('extends a trial with days and a reason', async () => {
    const fixture = await setup(
      'extend',
      branchCard({}, { current: subscription({ status: 'TRIAL', billingCycle: 'TRIAL' }) }),
    );
    const c = fixture.componentInstance;
    c.submit();
    http.expectNone(`${sub}/extend-trial`);

    c.extendForm.setValue({ days: 61, reason: 'Needs time to set up' });
    c.submit();
    http.expectNone(`${sub}/extend-trial`);

    c.extendForm.setValue({ days: 14, reason: 'Needs time to set up' });
    c.submit();
    const req = http.expectOne(`${sub}/extend-trial`);
    expect(req.request.body).toEqual({ days: 14, reason: 'Needs time to set up' });
    req.flush({ success: true, message: '', data: {} });
  });

  it('cancels at the period end by default and shows API errors', async () => {
    const fixture = await setup('cancel');
    const c = fixture.componentInstance;
    c.cancelForm.controls.reason.setValue('Closing the shop');
    c.submit();
    const req = http.expectOne(`${sub}/cancel`);
    expect(req.request.body).toEqual({ when: 'PERIOD_END', reason: 'Closing the shop' });
    req.flush(
      { success: false, message: 'A payment is pending for this branch', errors: [] },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('A payment is pending for this branch');
  });

  it('renews with the payment details', async () => {
    const fixture = await setup('renew');
    const c = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('Growth');
    c.paymentForm.patchValue({ paymentStatus: 'PENDING', paymentMethod: 'CHEQUE' });
    c.submit();
    const req = http.expectOne(`${sub}/renew`);
    expect(req.request.body).toEqual({
      paymentStatus: 'PENDING',
      paymentMethod: 'CHEQUE',
      referenceNo: null,
    });
    req.flush({ success: true, message: '', data: {} });
  });
});
