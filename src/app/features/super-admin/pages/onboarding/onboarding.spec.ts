import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { readOnboardingRow, readOnboardingSummary } from '../../services/onboarding.service';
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

  it('shows the stage funnel with API counts, and lists stuck tenants first', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    // Cumulative: each step counts tenants who reached it (columns 5, 0, 4, 3, 6).
    expect(page.funnel().map((s) => s.label)).toEqual([
      'Created tenants',
      'Login tenants',
      'Managers & staff added',
      'Active',
    ]);
    expect(page.funnel().map((s) => s.count)).toEqual([18, 13, 13, 9]);
    expect(page.stuckCount()).toBe(2);
    expect(page.stuckRows().map((r) => r.name)).toEqual(['Brow Bar']);
    expect(page.onTrackRows().map((r) => r.name)).toEqual([
      'Fit Studio',
      'Care Dental',
      'Glow Salon',
    ]);

    const el = fixture.nativeElement as HTMLElement;
    const names = [...el.querySelectorAll('tbody tr.clickable .cell-title')].map((n) =>
      n.textContent?.trim(),
    );
    expect(names).toEqual(['Brow Bar', 'Fit Studio', 'Care Dental', 'Glow Salon']);
    const groups = [...el.querySelectorAll('tbody tr.group .group-title')].map((n) =>
      n.textContent?.trim(),
    );
    expect(groups).toEqual(['Stuck', 'On track']);

    const text = el.textContent as string;
    expect(text).toContain('75%');
    expect(text).toContain('1.8 days');
    expect(text).toContain('Bill on more days');
  });

  it('lists everyone who reached a step, and clicking it again shows all', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.setStep('TEAM_ADDED');
    const reqs = http.match((r) => r.url === `${base}/pipeline`);
    expect(reqs.map((r) => r.request.params.get('stage'))).toEqual([
      'SET_UP',
      'FIRST_BILL',
      'ACTIVE',
    ]);
    reqs.forEach((r) => r.flush(ok([], META)));
    expect(page.hasFilters()).toBe(true);

    page.setStep('TEAM_ADDED');
    const req = http.expectOne((r) => r.url === `${base}/pipeline`);
    expect(req.request.params.get('stage')).toBeNull();
    req.flush(ok([], META));
  });

  it('sends no stage for Created, since every tenant was created', async () => {
    const fixture = await setup();
    fixture.componentInstance.setStep('CREATED');
    const req = http.expectOne((r) => r.url === `${base}/pipeline`);
    expect(req.request.params.get('stage')).toBeNull();
    req.flush(ok([], META));
  });

  it('asks for first-bill and active tenants when Active is picked, and joins them', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.setStep('ACTIVE');
    const reqs = http.match((r) => r.url === `${base}/pipeline`);
    expect(reqs.map((r) => r.request.params.get('stage'))).toEqual(['FIRST_BILL', 'ACTIVE']);
    reqs[0].flush(ok([row('Brow Bar', 'FIRST_BILL')], { ...META, totalRecords: 1 }));
    reqs[1].flush(ok([row('Glow Salon', 'ACTIVE')], { ...META, totalRecords: 1 }));
    expect(page.rows().map((r) => r.name)).toEqual(['Brow Bar', 'Glow Salon']);
    expect(page.meta()?.totalRecords).toBe(2);
    expect(page.rows().map((r) => page.stepNames[page.stepOf(r.stage)])).toEqual([
      'Active',
      'Active',
    ]);
  });

  it('nudges a tenant and offers to send anyway after a 409', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.open(page.onTrackRows()[0]);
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

describe('onboarding row reader', () => {
  it('uses the business name, falling back to the owner only when there is none', () => {
    const nested = readOnboardingRow({
      tenant: {
        id: 'adm_1',
        name: 'sameer',
        profile: { businessName: 'anique', businessType: 'Salon', city: 'Hyderabad' },
      },
      stage: 'SIGNED_UP',
    });
    expect(nested.name).toBe('anique');
    expect(nested.owner).toBe('sameer');
    expect(nested.industry).toBe('Salon');
    expect(nested.city).toBe('Hyderabad');

    expect(
      readOnboardingRow({ tenant: { id: 'adm_2', name: 'Spa' }, stage: 'SIGNED_UP' }).name,
    ).toBe('Spa');
  });
});
