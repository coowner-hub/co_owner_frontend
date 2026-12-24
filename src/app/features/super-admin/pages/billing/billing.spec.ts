import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { readDue, readPaymentDetail } from '../../utils/billing-read';
import { META } from '../tenants/tenant-fixtures';
import { Billing } from './billing';
import { BillingCollections } from './billing-collections/billing-collections';
import { BillingAutopay } from './billing-autopay/billing-autopay';
import { BillingPayments } from './billing-payments/billing-payments';
import { BillingSettingsPanel, parseDays } from './billing-settings/billing-settings';
import { PaymentDetail } from './payment-detail/payment-detail';

const api = `${environment.apiUrl}/super-admin`;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

const PAYMENT = {
  id: 'pay_1',
  amount: '589.00',
  taxAmount: '90.00',
  refundedAmount: '0',
  netAmount: '589.00',
  currency: 'INR',
  method: 'UPI',
  status: 'PENDING',
  referenceNo: 'UTR123',
  invoiceNumber: null,
  invoiceId: null,
  paidAt: null,
  createdAt: '2026-12-20T10:00:00Z',
  subscription: { status: 'PENDING', billingCycle: 'MONTHLY', plan: { name: 'Starter' } },
  branch: { id: 'br_1', name: 'Main branch' },
  tenant: { id: 'adm_1', businessName: 'Glow Studio' },
};

function providers(can: (area: string, level?: string) => boolean = () => true) {
  return [
    provideHttpClient(),
    provideHttpClientTesting(),
    provideRouter([]),
    { provide: AuthService, useValue: { can } },
  ];
}

describe('Billing', () => {
  let http: HttpTestingController;
  afterEach(() => http?.verify());

  it('hides everything without billing access', async () => {
    TestBed.configureTestingModule({ imports: [Billing], providers: providers(() => false) });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Billing);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('don’t have access to billing');
  });

  it('shows collections figures and the branches due, and sends a reminder', async () => {
    TestBed.configureTestingModule({ imports: [BillingCollections], providers: providers() });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BillingCollections);
    fixture.detectChanges();
    const notify = vi.fn();
    fixture.componentInstance.notify.subscribe(notify);

    http.expectOne(`${api}/billing/summary`).flush(
      ok({
        collected: { count: 4, amount: '2396.00', tax: '365.00' },
        refunded: { count: 1, amount: '499.00' },
        net: '1897.00',
        mrr: '2246.17',
        arr: '26954.04',
        payingBranches: 3,
        pendingVerification: { count: 2, amount: '998.00' },
        dueIn7Days: 1,
        trialsEndingIn7Days: 0,
        pastDue: 2,
        expiredLast30Days: 3,
      }),
    );
    const due = http.expectOne((r) => r.url === `${api}/billing/dues`);
    expect(due.request.params.get('state')).toBe('DUE_SOON');
    due.flush(
      ok(
        [
          {
            state: 'DUE_SOON',
            daysLeft: 3,
            subscription: {
              endsAt: '2026-12-26T00:00:00Z',
              billingCycle: 'MONTHLY',
              plan: { name: 'Growth' },
            },
            renewal: { plan: { name: 'Growth' }, price: '999.00', tax: '179.82', total: '1178.82' },
            branch: { id: 'br_1', name: 'Main branch' },
            tenant: { id: 'adm_1', businessName: 'Spa Nest' },
            lastReminder: null,
          },
        ],
        META,
      ),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('₹2,396');
    expect(text).toContain('Spa Nest');
    expect(text).toContain('in 3 days');
    expect(text).toContain('₹1,178.82');

    fixture.componentInstance.setState('PAST_DUE');
    const pastDue = http.expectOne((r) => r.url === `${api}/billing/dues`);
    expect(pastDue.request.params.get('state')).toBe('PAST_DUE');
    pastDue.flush(ok([readDueRaw()], META));

    fixture.componentInstance.channel.set('EMAIL');
    fixture.componentInstance.remind(readDue(readDueRaw()));
    const remind = http.expectOne(`${api}/billing/branches/br_1/remind`);
    expect(remind.request.body).toEqual({ channel: 'EMAIL' });
    remind.flush(ok({ kind: 'PAST_DUE', reminders: [{ id: 'r1', status: 'SENT' }], skipped: [] }));
    http.expectOne((r) => r.url === `${api}/billing/dues`).flush(ok([], META));
    expect(notify).toHaveBeenCalledWith({ message: 'Reminder sent to Main branch' });
  });

  it('lists payments with filters and exports them as CSV', async () => {
    TestBed.configureTestingModule({ imports: [BillingPayments], providers: providers() });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BillingPayments);
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${api}/billing/payments`).flush(ok([PAYMENT], META));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Main branch');

    const component = fixture.componentInstance;
    component.set('status', 'SUCCESS');
    const filtered = http.expectOne((r) => r.url === `${api}/billing/payments`);
    expect(filtered.request.params.get('status')).toBe('SUCCESS');
    filtered.flush(ok([], META));

    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    component.exportCsv();
    const csv = http.expectOne((r) => r.url === `${api}/billing/payments/export`);
    expect(csv.request.params.get('status')).toBe('SUCCESS');
    expect(csv.request.responseType).toBe('blob');
    csv.flush(new Blob(['a,b']));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('lists payments waiting for verification', async () => {
    TestBed.configureTestingModule({ imports: [BillingPayments], providers: providers() });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BillingPayments);
    fixture.componentRef.setInput('mode', 'pending');
    fixture.detectChanges();
    http.expectOne(`${api}/payments/pending`).flush(ok({ payments: [PAYMENT] }));
    await fixture.whenStable();
    expect(fixture.componentInstance.rows().map((p) => p.id)).toEqual(['pay_1']);
  });

  describe('payment detail', () => {
    async function open(payment: object = PAYMENT) {
      TestBed.configureTestingModule({ imports: [PaymentDetail], providers: providers() });
      http = TestBed.inject(HttpTestingController);
      const fixture = TestBed.createComponent(PaymentDetail);
      fixture.componentRef.setInput('paymentId', 'pay_1');
      fixture.detectChanges();
      await fixture.whenStable();
      http.expectOne(`${api}/billing/payments/pay_1`).flush(ok(payment));
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture;
    }

    it('verifies a pending payment', async () => {
      const fixture = await open();
      const c = fixture.componentInstance;
      c.ask('verify');
      c.notesForm.setValue({ notes: 'UTR matched' });
      c.confirm();
      const req = http.expectOne(`${api}/payments/pay_1/verify`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ verificationNotes: 'UTR matched' });
      req.flush(ok({}));
      http.expectOne(`${api}/billing/payments/pay_1`).flush(ok({ ...PAYMENT, status: 'SUCCESS' }));
      expect(c.detail()?.status).toBe('SUCCESS');
    });

    it('needs a reason to reject', async () => {
      const fixture = await open();
      const c = fixture.componentInstance;
      c.ask('reject');
      c.confirm();
      http.expectNone(`${api}/payments/pay_1/reject`);
      c.notesForm.setValue({ notes: 'No such UTR' });
      c.confirm();
      const req = http.expectOne(`${api}/payments/pay_1/reject`);
      expect(req.request.body).toEqual({ verificationNotes: 'No such UTR' });
      req.flush(ok({}));
      http.expectOne(`${api}/billing/payments/pay_1`).flush(ok({ ...PAYMENT, status: 'FAILED' }));
    });

    it('creates a Razorpay payment link', async () => {
      const fixture = await open();
      const c = fixture.componentInstance;
      c.notifyTenant.set(false);
      c.createLink();
      const req = http.expectOne(`${api}/billing/payments/pay_1/payment-link`);
      expect(req.request.body).toEqual({ notify: false });
      req.flush(
        ok({
          paymentId: 'pay_1',
          linkId: 'plink_1',
          url: 'https://rzp.io/i/abc',
          reused: false,
          notified: false,
        }),
      );
      fixture.detectChanges();
      const input = fixture.nativeElement.querySelector(
        'input[aria-label="Payment link"]',
      ) as HTMLInputElement;
      expect(input.value).toBe('https://rzp.io/i/abc');
    });

    it('records a partial refund and issues a missing invoice', async () => {
      const fixture = await open({ ...PAYMENT, status: 'SUCCESS', paidAt: '2026-12-20T10:00:00Z' });
      const c = fixture.componentInstance;
      c.ask('refund');
      c.refundForm.patchValue({
        full: false,
        amount: 100,
        method: 'CASH',
        reason: 'Goodwill refund',
      });
      c.confirm();
      const req = http.expectOne(`${api}/billing/payments/pay_1/refund`);
      expect(req.request.body).toEqual({
        amount: 100,
        method: 'CASH',
        reason: 'Goodwill refund',
        referenceNo: null,
        refundedAt: undefined,
      });
      req.flush(ok({}));
      http
        .expectOne(`${api}/billing/payments/pay_1`)
        .flush(ok({ ...PAYMENT, status: 'PARTIALLY_REFUNDED', refundedAmount: '100' }));

      c.issueInvoice();
      http
        .expectOne(`${api}/billing/payments/pay_1/invoice`)
        .flush(ok({ id: 'inv_1', invoiceNumber: 'KO-0001' }));
      http.expectOne(`${api}/billing/payments/pay_1`).flush(ok(PAYMENT));
    });

    it('reads the detail when the API nests it under payment', () => {
      const d = readPaymentDetail({
        payment: { ...PAYMENT, status: 'SUCCESS' },
        invoice: { id: 'inv_1', invoiceNumber: 'KO-0001', total: '589.00' },
        refunds: [{ id: 'rf_1', amount: '100', method: 'CASH', reason: 'Goodwill' }],
      });
      expect(d.status).toBe('SUCCESS');
      expect(d.invoice?.invoiceNumber).toBe('KO-0001');
      expect(d.refunds[0].amount).toBe('100');
      expect(d.tenant?.name).toBe('Glow Studio');
    });
  });

  it('cancels an autopay mandate with a reason', async () => {
    TestBed.configureTestingModule({ imports: [BillingAutopay], providers: providers() });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BillingAutopay);
    fixture.detectChanges();
    const mandate = {
      id: 'sub_1',
      branchId: 'br_1',
      status: 'ACTIVE',
      amount: '1178.82',
      chargedCount: 2,
    };
    http.expectOne((r) => r.url === `${api}/billing/autopay`).flush(ok([mandate], META));
    const c = fixture.componentInstance;
    c.askCancel(c.rows()[0]);
    c.cancelForm.setValue({ reason: 'Tenant asked' });
    c.confirmCancel();
    const req = http.expectOne(`${api}/billing/branches/br_1/autopay/cancel`);
    expect(req.request.body).toEqual({ reason: 'Tenant asked' });
    req.flush(ok({ ...mandate, status: 'CANCELLED' }));
    http.expectOne((r) => r.url === `${api}/billing/autopay`).flush(ok([], META));
  });

  it('saves only the billing settings that changed', async () => {
    TestBed.configureTestingModule({ imports: [BillingSettingsPanel], providers: providers() });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BillingSettingsPanel);
    fixture.detectChanges();
    http.expectOne(`${api}/billing/settings`).flush(
      ok({
        graceDays: 3,
        reminderDaysBefore: [7, 3, 1],
        remindersEnabled: true,
        taxEnabled: false,
        taxRate: '18.00',
        legalName: 'Koowner Pvt Ltd',
        gstin: null,
        state: null,
        invoicePrefix: 'KO-',
      }),
    );
    const c = fixture.componentInstance;
    c.form.patchValue({ graceDays: 5, reminderDays: '1, 7' });
    c.save();
    const req = http.expectOne(`${api}/billing/settings`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ graceDays: 5, reminderDaysBefore: [7, 1] });
    req.flush(ok({ graceDays: 5, reminderDaysBefore: [7, 1], invoicePrefix: 'KO-' }));

    // GST needs legal name, GSTIN and state before it can be turned on.
    c.form.patchValue({ taxEnabled: true });
    expect(c.taxMissing()).toEqual(['legal name', 'GSTIN', 'state']);
    c.save();
    http.expectNone(`${api}/billing/settings`);
  });

  it('parses reminder days', () => {
    expect(parseDays('3, 7 1')).toEqual([7, 3, 1]);
    expect(parseDays('')).toEqual([]);
    expect(parseDays('0')).toBeNull();
    expect(parseDays('1,2,3,4,5,6')).toBeNull();
  });
});

function readDueRaw() {
  return {
    state: 'PAST_DUE',
    daysLeft: -2,
    subscription: { endsAt: '2026-12-21T00:00:00Z', graceEndsAt: '2026-12-24T00:00:00Z' },
    branch: { id: 'br_1', name: 'Main branch' },
    tenant: { id: 'adm_1', businessName: 'Spa Nest' },
  };
}
