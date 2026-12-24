import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { META } from '../tenants/tenant-fixtures';
import { readAtRisk, readSummary } from '../../utils/dashboard-read';
import { Dashboard, buildChart, compactMoney } from './dashboard';

const dash = `${environment.apiUrl}/super-admin/dashboard`;
const ok = <T>(data: T, meta?: typeof META) => ({ success: true, message: 'OK', data, meta });

const summary = {
  currency: 'INR',
  mrr: { current: '740000.00', previous: '666666.67' },
  activeTenants: { current: 38, previous: 32 },
  newTenants: 7,
  churnedTenants: 1,
  churnRate: { current: 2.1, previous: 2.5 },
  trialConversion: { rate: 60 },
  overdue: { branches: 5, tenants: 4, amount: '84000.00', oldestDays: 8 },
  revenueCollected: '690000.00',
};

const movement = {
  currency: 'INR',
  months: [
    {
      month: '2026-11',
      mrr: '660000',
      new: '50000',
      expansion: '10000',
      contraction: '0',
      churn: '-5000',
    },
    {
      month: '2026-12',
      mrr: '740000',
      new: '62000',
      expansion: '18000',
      contraction: '0',
      churn: '-9000',
      partial: true,
    },
  ],
};

const atRisk = [
  {
    adminId: 'adm_9',
    businessName: 'Lash Lab',
    score: 82,
    reasons: [{ code: 'PAST_DUE', detail: 'Payment overdue 8 days' }, { code: 'INACTIVE_OWNER' }],
  },
  { adminId: 'adm_7', businessName: 'Nail Nest', score: 45, reasons: ['TRIAL_ENDING'] },
];

describe('Dashboard', () => {
  let http: HttpTestingController;

  async function setup(can: (area: string) => boolean = () => true) {
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function flushAll() {
    const s = http.expectOne((r) => r.url === `${dash}/summary`);
    expect(s.request.params.get('range')).toBe('30d');
    s.flush(ok(summary));
    const m = http.expectOne((r) => r.url === `${dash}/mrr-movement`);
    expect(m.request.params.get('months')).toBe('6');
    m.flush(ok(movement));
    const risk = http.expectOne((r) => r.url === `${dash}/at-risk`);
    expect(risk.request.params.get('limit')).toBe('5');
    risk.flush(ok(atRisk, { ...META, totalRecords: 6 }));
    http.expectOne(`${dash}/revenue-by-industry`).flush(
      ok({
        industries: [
          { code: 'SALON', name: 'Salon', mrr: '620000', activeTenants: 24 },
          { code: 'CLINIC', name: 'Clinic', mrr: '120000', activeTenants: 8 },
          { code: 'GYM', name: 'Gym', mrr: '0', activeTenants: 0 },
        ],
      }),
    );
    http.expectOne(`${dash}/tenants-by-plan`).flush(
      ok({
        plans: [
          { id: 'p1', name: 'Starter', tenants: 21, branches: 24, mrr: '10479' },
          { id: 'p2', name: 'Growth', tenants: 13, branches: 15, mrr: '19487' },
        ],
      }),
    );
  }

  afterEach(() => http?.verify());

  it('shows the KPIs, MRR movement, at-risk tenants and breakdowns from the API', async () => {
    const fixture = await setup();
    flushAll();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('₹7,40,000');
    expect(text).toContain('+11% vs 30 days ago');
    expect(text).toContain('38');
    expect(text).toContain('+6 vs 30 days ago');
    expect(text).toContain('2.1%');
    expect(text).toContain('-0.4 pts vs 30 days ago');
    expect(text).toContain('₹84,000');
    expect(text).toContain('4 tenants, 5 branches, oldest 8 days');

    expect(text).toContain('MRR movement');
    expect(text).toContain('Dec (so far)');
    expect(text).toContain('New +₹62K');
    expect(text).toContain('Churn -₹9K');

    expect(text).toContain('Lash Lab');
    expect(text).toContain('Payment overdue 8 days · +1 more');
    expect(text).toContain('Trial ends within 3 days');
    expect(text).toContain('Top 2 of 6');
    const badges = [...fixture.nativeElement.querySelectorAll('.risk-list .badge')].map(
      (b: Element) => b.textContent?.trim(),
    );
    expect(badges).toEqual(['High', 'Medium']);
    const link = fixture.nativeElement.querySelector(
      '.risk-list a.tenant-name',
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/super-admin/tenants?tenant=adm_9');

    const industries = fixture.nativeElement.querySelector('.industry-list').textContent;
    expect(industries).toContain('84%');
    expect(industries).toContain('16%');
    expect(industries).not.toContain('Gym');
    const plans = fixture.nativeElement.querySelector('.plan-list').textContent;
    expect(plans).toContain('Starter');
    expect(plans).toContain('21');
  });

  it('reloads only the summary when the range changes', async () => {
    const fixture = await setup();
    flushAll();
    await fixture.whenStable();

    fixture.componentInstance.setRange('90d');
    const req = http.expectOne((r) => r.url === `${dash}/summary`);
    expect(req.request.params.get('range')).toBe('90d');
    req.flush(ok(summary));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('vs 90 days ago');
  });

  it('shows an error with a retry for a failed section', async () => {
    const fixture = await setup();
    http
      .expectOne((r) => r.url === `${dash}/at-risk`)
      .flush({ success: false, message: 'Boom' }, { status: 500, statusText: 'Server error' });
    http.expectOne((r) => r.url === `${dash}/summary`).flush(ok(summary));
    http.expectOne((r) => r.url === `${dash}/mrr-movement`).flush(ok(movement));
    http.expectOne(`${dash}/revenue-by-industry`).flush(ok({ industries: [] }));
    http.expectOne(`${dash}/tenants-by-plan`).flush(ok({ plans: [] }));
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.risk-list')).toBeNull();
    fixture.componentInstance.loadAtRisk();
    http.expectOne((r) => r.url === `${dash}/at-risk`).flush(ok([], META));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No tenant is at risk right now.');
  });

  it('calls nothing without dashboard access', async () => {
    const fixture = await setup((area) => area !== 'DASHBOARD');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('You don’t have access to the dashboard.');
    http.expectNone(() => true);
  });
});

describe('dashboard readers', () => {
  it('reads plain-number fields and works out churn when the API leaves it out', () => {
    const s = readSummary({
      mrr: 1000,
      mrrAtStart: 800,
      activeTenants: 20,
      activeTenantsAtStart: 25,
      churnedTenants: 5,
    });
    expect(s.mrr).toEqual({ value: 1000, previous: 800, changePercent: 25 });
    expect(s.activeTenants.value).toBe(20);
    expect(s.churnRate.value).toBe(20);
    expect(s.currency).toBe('INR');
    expect(s.overdue.amount).toBeNull();
  });

  it('rates risk by score when the API sends no level', () => {
    expect(readAtRisk({ id: 'a', name: 'X', score: 75, reasons: [] }).level).toBe('HIGH');
    expect(readAtRisk({ id: 'a', name: 'X', score: 10, reasons: [] }).level).toBe('LOW');
    expect(readAtRisk({ id: 'a', name: 'X', severity: 'medium', score: 90 }).level).toBe('MEDIUM');
  });
});

describe('dashboard chart helpers', () => {
  it('builds chart geometry with month-on-month change', () => {
    const chart = buildChart([
      { month: 'Jul', label: 'July 2026', amount: 1000, partial: false },
      { month: 'Aug', label: 'August 2026', amount: 1500, partial: true },
    ]);
    expect(chart.points[0].change).toBeNull();
    expect(chart.points[1].change).toBe(50);
    expect(chart.peak.month).toBe('Aug');
    expect(chart.points[1].y).toBeLessThan(chart.points[0].y);
  });

  it('shortens money the Indian way', () => {
    expect(compactMoney(950)).toBe('₹950');
    expect(compactMoney(45000)).toBe('₹45K');
    expect(compactMoney(120000)).toBe('₹1.2L');
    expect(compactMoney(34000000)).toBe('₹3.4Cr');
    expect(compactMoney(-9000)).toBe('-₹9K');
  });
});
