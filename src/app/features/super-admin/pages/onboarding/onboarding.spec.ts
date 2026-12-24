import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { readOnboardingSummary } from '../../services/onboarding.service';
import { META } from '../tenants/tenant-fixtures';
import { Onboarding } from './onboarding';

const base = `${environment.apiUrl}/super-admin/onboarding`;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

const row = (name: string, stage: string, extra: Record<string, unknown> = {}) => ({
  tenant: {
    id: 'adm_' + name.replace(/\s/g, ''),
    businessName: name,
    name: 'Owner of ' + name,
    phone: '+91 98765 43210',
    industry: { name: 'Salon' },
  },
  stage,
  stuck: false,
  daysSinceSignup: 2,
  nextStep: 'Add a service',
  checklist: { loggedIn: true, servicesAdded: 0, staffAdded: 1, bills: 0, billsLast7Days: 0 },
  daysToFirstBill: null,
  lastNudge: null,
  ...extra,
});

describe('Onboarding pipeline', () => {
  let http: HttpTestingController;

  async function setup() {
    TestBed.configureTestingModule({
      imports: [Onboarding],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can: () => true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Onboarding);
    fixture.detectChanges();
    await fixture.whenStable();
    const summary = http.expectOne((r) => r.url === `${base}/summary`);
    expect(summary.request.params.get('range')).toBe('30d');
    summary.flush(ok({ signedUp: 20, active: 15, avgDaysToFirstBill: 1.8, stuck: 2 }));
    const pipeline = http.expectOne((r) => r.url === `${base}/pipeline`);
    expect(pipeline.request.params.get('limit')).toBe('100');
    pipeline.flush(
      ok(
        [
          row('Brow Bar', 'FIRST_BILL', {
            stuck: true,
            daysSinceSignup: 9,
            nextStep: 'Bill on more days',
          }),
          row('Fit Studio', 'SIGNED_UP', { daysSinceSignup: 0 }),
          row('Care Dental', 'SET_UP'),
          row('Glow Salon', 'ACTIVE', { daysSinceSignup: 4 }),
        ],
        {
          ...META,
          totalRecords: 4,
          columns: { SIGNED_UP: 5, LOGGED_IN: 0, SET_UP: 4, FIRST_BILL: 3, ACTIVE: 6, STUCK: 2 },
        },
      ),
    );
    http
      .expectOne(`${environment.apiUrl}/super-admin/industries`)
      .flush(ok([{ code: 'SALON', name: 'Salon' }]));
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http?.verify());

  it('sorts tenants into stage columns, with stuck ones separate and API counts', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    const cols = page.columns();
    expect(cols.map((c) => c.count)).toEqual([5, 0, 4, 3, 6, 2]);
    expect(cols.map((c) => c.items.map((i) => i.name))).toEqual([
      ['Fit Studio'],
      [],
      ['Care Dental'],
      [],
      ['Glow Salon'],
      ['Brow Bar'],
    ]);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('75%');
    expect(text).toContain('1.8 days');
    expect(text).toContain('Bill on more days');
  });

  it('nudges a tenant and offers to send anyway after a 409', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.open(page.columns()[0].items[0]);
    page.nudgeForm.setValue({ channel: 'WHATSAPP', note: '' });

    page.nudge();
    const first = http.expectOne(`${base}/adm_FitStudio/nudge`);
    expect(first.request.body).toEqual({ channel: 'WHATSAPP', note: undefined });
    first.flush(
      { success: false, message: 'Nudged in the last 24 hours' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(page.needsForce()).toBe(true);
    expect(page.nudgeError()).toBe('Nudged in the last 24 hours');

    page.nudge(true);
    const second = http.expectOne(`${base}/adm_FitStudio/nudge`);
    expect(second.request.body.force).toBe(true);
    second.flush(ok({}));
    http.expectOne((r) => r.url === `${base}/pipeline`).flush(ok([], META));
    expect(page.toast()).toContain('Fit Studio nudged');
  });

  it('reloads with the stuck filter', async () => {
    const fixture = await setup();
    fixture.componentInstance.toggleStuck();
    const req = http.expectOne((r) => r.url === `${base}/pipeline`);
    expect(req.request.params.get('stuck')).toBe('true');
    req.flush(ok([], META));
  });
});

describe('onboarding summary reader', () => {
  it('works out activation from counts and reads fractions', () => {
    expect(readOnboardingSummary({ total: 10, active: 7 }).activationRate).toBe(70);
    expect(readOnboardingSummary({ activationRate: 0.74 }).activationRate).toBe(74);
    expect(readOnboardingSummary({ funnel: [{ stage: 'SET_UP', count: 4 }] }).funnel).toEqual({
      SET_UP: 4,
    });
  });
});
