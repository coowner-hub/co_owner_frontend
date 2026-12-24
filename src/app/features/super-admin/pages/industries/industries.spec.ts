import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { FeatureFlag, FlagMatrix } from '../../models/feature-flag.model';
import { Industry } from '../../models/industry.model';
import { Industries } from './industries';

const api = environment.apiUrl;
const industriesUrl = `${api}/super-admin/industries`;
const flagsUrl = `${api}/super-admin/feature-flags`;
const historyUrl = `${flagsUrl}/history`;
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

const salon: Industry = {
  id: 'ind_salon',
  code: 'SALON',
  name: 'Salon',
  description: null,
  terminology: { customer: 'Client', booking: 'Appointment' },
  sortOrder: 1,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  tenantCount: 12,
  modules: [{ id: 'flg_1', key: 'APPOINTMENTS', name: 'Appointments' }],
};

function flag(overrides: Partial<FeatureFlag> = {}): FeatureFlag {
  return {
    id: 'flg_1',
    key: 'APPOINTMENTS',
    name: 'Appointments',
    description: null,
    defaultEnabled: false,
    rolloutPercent: 100,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    overrideCount: 0,
    plans: { pln_basic: { enabled: true, source: 'RULE' } },
    industries: { ind_salon: { enabled: true, source: 'RULE' } },
    ...overrides,
  };
}

function matrix(flags: FeatureFlag[] = [flag()]): FlagMatrix {
  return {
    plans: [
      { id: 'pln_basic', code: 'BASIC', name: 'Basic', isActive: true },
      { id: 'pln_pro', code: 'PRO', name: 'Pro', isActive: true },
    ],
    industries: [{ id: 'ind_salon', code: 'SALON', name: 'Salon', isActive: true }],
    flags,
  };
}

describe('Industries', () => {
  let http: HttpTestingController;

  afterEach(() => http.verify());

  function create(flags: FeatureFlag[] = [flag()], canDo = true): Industries {
    TestBed.configureTestingModule({
      imports: [Industries],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { can: () => canDo, currentUser: { id: 'stf_1' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Industries);
    fixture.detectChanges();
    http.expectOne((r) => r.url === industriesUrl && r.method === 'GET').flush(ok([salon]));
    http.expectOne((r) => r.url === flagsUrl && r.method === 'GET').flush(ok(matrix(flags)));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    return fixture.componentInstance;
  }

  it('shows industries and the matrix, with default cells for plans without a rule', () => {
    const page = create();
    expect(page.industries()[0].name).toBe('Salon');
    expect(page.termsLine(page.industries()[0])).toBe('Client, Appointment');

    const f = page.flags()[0];
    expect(page.cell(f, 'PLAN', 'pln_basic')).toEqual({ enabled: true, source: 'RULE' });
    expect(page.cell(f, 'PLAN', 'pln_pro')).toEqual({ enabled: false, source: 'DEFAULT' });
  });

  it('sets a rule when a cell is clicked, and clears it with "Use default"', () => {
    const page = create();
    const f = page.flags()[0];
    const pro = page.planColumns()[1];

    page.toggleCell(f, 'PLAN', pro);
    const set = http.expectOne(`${flagsUrl}/flg_1/rules`);
    expect(set.request.method).toBe('PUT');
    expect(set.request.body).toEqual({ scope: 'PLAN', targetId: 'pln_pro', enabled: true });
    set.flush(ok(flag({ plans: { ...f.plans, pln_pro: { enabled: true, source: 'RULE' } } })));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    expect(page.cell(page.flags()[0], 'PLAN', 'pln_pro').source).toBe('RULE');

    page.resetCell(page.flags()[0], 'PLAN', pro);
    const clear = http.expectOne(`${flagsUrl}/flg_1/rules`);
    expect(clear.request.body.enabled).toBeNull();
    clear.flush(ok(flag()));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
  });

  it('reloads industry cards after an industry cell changes', () => {
    const page = create();
    page.toggleCell(page.flags()[0], 'INDUSTRY', page.industryColumns()[0]);
    http
      .expectOne(`${flagsUrl}/flg_1/rules`)
      .flush(ok(flag({ industries: { ind_salon: { enabled: false, source: 'RULE' } } })));
    http.expectOne((r) => r.url === industriesUrl).flush(ok([{ ...salon, modules: [] }]));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    expect(page.industries()[0].modules).toEqual([]);
  });

  it('steps a partial rollout up to the next stage', () => {
    const page = create([flag({ rolloutPercent: 20 })]);
    expect(page.rollouts()[0].next).toBe(50);
    page.stepUp(page.flags()[0]);
    const req = http.expectOne(`${flagsUrl}/flg_1/rollout`);
    expect(req.request.body).toEqual({ rolloutPercent: 50 });
    req.flush(ok(flag({ rolloutPercent: 50 })));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    expect(page.flags()[0].rolloutPercent).toBe(50);
  });

  it('creates an industry with its terms, dropping empty rows', () => {
    const page = create();
    page.openNewIndustry();
    expect(page.terms.length).toBe(3);
    page.industryForm.patchValue({ code: 'spa', name: 'Spa' });
    page.terms.at(0).patchValue({ value: 'Guest' });
    page.saveIndustry();

    const req = http.expectOne((r) => r.url === industriesUrl && r.method === 'POST');
    expect(req.request.body).toMatchObject({
      code: 'spa',
      name: 'Spa',
      terminology: { customer: 'Guest' },
    });
    req.flush(ok({ ...salon, id: 'ind_spa', code: 'SPA', name: 'Spa' }));
    http.expectOne((r) => r.url === industriesUrl && r.method === 'GET').flush(ok([salon]));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    http.expectOne((r) => r.url === flagsUrl && r.method === 'GET').flush(ok(matrix()));
    expect(page.creatingIndustry()).toBe(false);
  });

  it('refuses a word with no term name', () => {
    const page = create();
    page.openNewIndustry();
    page.industryForm.patchValue({ code: 'SPA', name: 'Spa' });
    page.terms.at(1).patchValue({ key: '', value: 'Session' });
    page.saveIndustry();

    expect(page.termsIncomplete()).toBe(true);
    http.expectNone((r) => r.method === 'POST');
    expect(page.creatingIndustry()).toBe(true);
  });

  it('forces a flag for one tenant from the flag drawer', () => {
    const page = create();
    page.openFlag(page.flags()[0]);
    http.expectOne(`${flagsUrl}/flg_1/overrides`).flush(ok([]));

    page.pickTenant({ id: 'adm_7', name: 'Riya', businessName: 'Glow Studio' } as never);
    page.overrideEnabled.set(false);
    page.overrideReason.set('Beta opt-out');
    page.saveOverride();

    const req = http.expectOne(`${flagsUrl}/flg_1/overrides/adm_7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ enabled: false, reason: 'Beta opt-out' });
    req.flush(
      ok({
        id: 'ovr_1',
        enabled: false,
        reason: 'Beta opt-out',
        createdAt: '',
        updatedAt: '',
        tenant: {
          id: 'adm_7',
          name: 'Riya',
          email: 'r@x.com',
          status: 'ACTIVE',
          businessName: 'Glow Studio',
        },
      }),
    );
    http
      .expectOne((r) => r.url === flagsUrl && r.method === 'GET')
      .flush(ok(matrix([flag({ overrideCount: 1 })])));
    http.expectOne((r) => r.url === historyUrl).flush(ok([], emptyMeta));
    expect(page.overrides().length).toBe(1);
    expect(page.selectedFlag()?.overrideCount).toBe(1);
  });

  it('is read-only without feature-flag edit rights', () => {
    const page = create([flag()], false);
    page.toggleCell(page.flags()[0], 'PLAN', page.planColumns()[1]);
    http.expectNone(`${flagsUrl}/flg_1/rules`);
    expect(page.canEdit).toBe(false);
  });
});
