import { paymentBranch, paymentPeriod, readPayment } from './billing-read';

describe('billing-read', () => {
  it('reads the period a payment covers from its subscription', () => {
    const raw = {
      id: 'pay_1',
      subscription: { startsAt: '2026-12-23T00:00:00Z', endsAt: '2027-01-23T00:00:00Z' },
    };
    expect(paymentPeriod(raw)).toEqual({
      startsAt: '2026-12-23T00:00:00Z',
      endsAt: '2027-01-23T00:00:00Z',
    });
    expect(readPayment(raw).endsAt).toBe('2027-01-23T00:00:00Z');
  });

  it('accepts other likely period names, and null when there is none', () => {
    expect(paymentPeriod({ subscription: { currentPeriodEnd: '2027-02-01' } }).endsAt).toBe(
      '2027-02-01',
    );
    expect(paymentPeriod({ periodEnd: '2027-03-01' }).endsAt).toBe('2027-03-01');
    expect(paymentPeriod({ id: 'pay_2' })).toEqual({ startsAt: null, endsAt: null });
  });

  it('finds the branch on the payment or on its subscription', () => {
    expect(paymentBranch({ branch: { id: 'br_1', name: 'KPHB' } })?.name).toBe('KPHB');
    expect(
      paymentBranch({ subscription: { branch: { id: 'br_2', name: 'Bengaluru' } } })?.name,
    ).toBe('Bengaluru');
    expect(paymentBranch({ id: 'pay_3' })).toBeNull();
  });
});
