import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { Plan, TrialSettings } from '../../models/plan.model';
import { Plans } from './plans';

const api = environment.apiUrl;
const plansUrl = `${api}/super-admin/plans`;
const trialUrl = `${api}/super-admin/trial-settings`;
const historyUrl = `${plansUrl}/history`;
const ok = <T>(data: T, meta?: unknown) => ({
  success: true,
  message: 'ok',
  data,
  ...(meta ? { meta } : {}),
});
const emptyMeta = {
  page: 1,
  limit: 8,
  totalRecords: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPreviousPage: false,
};

function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 'pln_starter',
    name: 'Starter',
    code: 'STARTER',
    description: 'For growing teams',
    monthlyPrice: '2000.00',
    yearlyPrice: '20000.00',
    currency: 'INR',
    maxStaffSeats: 10,
    maxBillsPerMonth: null,
    maxMessagesPerMonth: 5000,
    storageLimitMb: 1024,
    highlights: [],
    features: { appointments: true, multi_branch: false },
    isPopular: false,
    sortOrder: 1,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    usage: { branches: 6, tenants: 4 },
    isTrialPlan: false,
    ...overrides,
  };
}

const trial: TrialSettings = {
  isEnabled: true,
  trialDays: 14,
  planId: 'pln_starter',
  plan: { id: 'pln_starter', name: 'Starter', code: 'STARTER', isActive: true },
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('Plans', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  function create(plans: Plan[] = [plan()], canDo = true): Plans {
    TestBed.configureTestingModule({
      imports: [Plans],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { can: () => canDo, currentUser: { id: 'stf_1' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Plans);
    fixture.detectChanges();
    http.expectOne((r) => r.url === plansUrl && r.method === 'GET').flush(ok(plans));
    http.expectOne(trialUrl).flush(ok(trial));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    return fixture.componentInstance;
  }

  /** After a save, the page reloads plans and history. */
  function flushReload(plans: Plan[]): void {
    http.expectOne((r) => r.url === plansUrl && r.method === 'GET').flush(ok(plans));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
  }

  it('shows plans with prices for the chosen billing period', () => {
    const page = create([plan(), plan({ id: 'pln_basic', name: 'Basic', yearlyPrice: null })]);
    expect(page.plans().length).toBe(2);
    expect(page.featureKeys()).toEqual(['appointments', 'multi_branch']);
    expect(page.featureLabel('multi_branch')).toBe('Multi branch');

    page.billing.set('yearly');
    expect(page.price(page.plans()[0])).toBe('20000.00');
    expect(page.price(page.plans()[1])).toBeNull();
    expect(page.yearlySaving(page.plans()[0])).toBe(17);
  });

  it('creates a plan, sending blank limits as unlimited', () => {
    const page = create();
    page.openNew();
    page.form.patchValue({ code: 'growth', name: 'Growth', monthlyPrice: 3000 });
    page.toggleFeature('appointments');
    page.save();

    const req = http.expectOne((r) => r.url === plansUrl && r.method === 'POST');
    expect(req.request.body).toMatchObject({
      code: 'GROWTH',
      name: 'Growth',
      monthlyPrice: 3000,
      yearlyPrice: null,
      maxStaffSeats: null,
      storageLimitMb: null,
      features: { appointments: true, multi_branch: false },
      highlights: [],
    });
    req.flush(ok(plan({ id: 'pln_growth', name: 'Growth' })));
    flushReload([plan(), plan({ id: 'pln_growth', name: 'Growth' })]);

    expect(page.editorFor()).toBeNull();
    expect(page.toast()).toBe('Growth plan created');
  });

  it('edits a plan without sending its code', () => {
    const page = create();
    page.openEditor(page.plans()[0]);
    expect(page.form.controls.code.disabled).toBe(true);
    expect(page.editWarning()).toContain('apply to new subscriptions only');

    page.form.patchValue({ monthlyPrice: 2500 });
    page.save();
    const req = http.expectOne(`${plansUrl}/pln_starter`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body.code).toBeUndefined();
    expect(req.request.body.monthlyPrice).toBe(2500);
    req.flush(ok(plan({ monthlyPrice: '2500.00' })));
    flushReload([plan({ monthlyPrice: '2500.00' })]);
  });

  it('keeps the editor open and shows the API error when saving fails', () => {
    const page = create();
    page.openNew();
    page.form.patchValue({ code: 'STARTER', name: 'Again', monthlyPrice: 10 });
    page.save();
    http
      .expectOne((r) => r.url === plansUrl && r.method === 'POST')
      .flush(
        {
          success: false,
          message: 'Validation failed',
          errors: [{ field: 'code', message: 'Code already in use' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(page.editorFor()).toBe('new');
    expect(page.fieldErrors()['code']).toBe('Code already in use');
  });

  it('won’t archive the trial plan, and archives others after confirming', () => {
    const page = create([
      plan({ isTrialPlan: true }),
      plan({ id: 'pln_old', name: 'Old', usage: { branches: 0, tenants: 0 } }),
    ]);
    page.askArchive(page.plans()[0]);
    expect(page.confirm()).toBeNull();
    expect(page.toastError()).toBe(true);

    page.askArchive(page.plans()[1]);
    page.confirmAction();
    http
      .expectOne(`${plansUrl}/pln_old/archive`)
      .flush(ok(plan({ id: 'pln_old', isActive: false })));
    flushReload([plan({ isTrialPlan: true })]);
    expect(page.confirm()).toBeNull();
  });

  it('saves the free-trial settings', () => {
    const page = create();
    page.trialForm.patchValue({ trialDays: 30 });
    page.trialForm.markAsDirty();
    page.saveTrial();
    const req = http.expectOne(trialUrl);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ isEnabled: true, trialDays: 30, planId: 'pln_starter' });
    req.flush(ok({ ...trial, trialDays: 30 }));
    flushReload([plan()]);
    expect(page.trial()?.trialDays).toBe(30);
  });

  it('is read-only without billing permissions', () => {
    const page = create([plan()], false);
    expect(page.canEdit).toBe(false);
    expect(page.trialForm.disabled).toBe(true);
  });
});
