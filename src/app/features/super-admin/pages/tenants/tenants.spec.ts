import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { META, tenantDetail, tenantRow } from './tenant-fixtures';
import { Tenants, joinCsv } from './tenants';
import { TenantBulk } from './tenant-bulk/tenant-bulk';

const api = environment.apiUrl;
const base = `${api}/super-admin/tenants`;

describe('Tenants', () => {
  let http: HttpTestingController;

  function setup(canEdit = true) {
    TestBed.configureTestingModule({
      imports: [Tenants],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can: () => canEdit, currentUser: { id: 'stf_1' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Tenants);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url === `${api}/super-admin/plans`)
      .flush({ success: true, message: '', data: [] });
    http
      .expectOne((r) => r.url === `${api}/super-admin/industries`)
      .flush({ success: true, message: '', data: [] });
    return fixture;
  }

  /** The City filter's option load: the list, 100 at a time. */
  const isCityLoad = (r: { url: string; params: { get(name: string): string | null } }) =>
    r.url === base && r.params.get('limit') === '100';

  function flushCities(rows = [tenantRow()]) {
    for (const req of http.match(isCityLoad)) {
      req.flush({
        success: true,
        message: '',
        data: rows,
        meta: { ...META, totalRecords: rows.length },
      });
    }
  }

  function flushList(rows = [tenantRow()]) {
    flushCities();
    const req = http.expectOne((r) => r.url === base && !isCityLoad(r));
    req.flush({
      success: true,
      message: '',
      data: rows,
      meta: { ...META, totalRecords: rows.length },
    });
    return req;
  }

  function flushSummary() {
    http.expectOne(`${base}/summary`).flush({
      success: true,
      message: '',
      data: {
        total: 12,
        active: 11,
        suspended: 1,
        paid: 8,
        trial: 3,
        pendingPayment: 1,
        pastDue: 2,
        expired: 0,
      },
    });
  }

  afterEach(() => http.verify());

  it('lists tenants with their subscription state and tab counts', async () => {
    const fixture = setup();
    flushList([
      tenantRow({ subscriptionState: 'TRIAL', trialEndsAt: '2027-01-05T00:00:00Z', plans: [] }),
    ]);
    flushSummary();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Glow Studio');
    expect(text).toContain('Trial');
    expect(text).toContain('Ends 5 Jan 2027');
    expect(text).toContain('Past due');
    const pastDueTab = [...fixture.nativeElement.querySelectorAll('.tab')].find((b: HTMLElement) =>
      b.textContent?.includes('Past due'),
    ) as HTMLElement;
    expect(pastDueTab.classList).toContain('alert');
  });

  it('sends the tab, search and sort as query params', () => {
    const fixture = setup();
    flushList();
    flushSummary();
    const page = fixture.componentInstance;

    page.setTab('PAST_DUE');
    let req = flushList();
    expect(req.request.params.get('subscription')).toBe('PAST_DUE');
    expect(req.request.params.get('status')).toBeNull();
    expect(req.request.params.get('sortBy')).toBe('createdAt');

    page.setTab('suspended');
    req = flushList();
    expect(req.request.params.get('status')).toBe('SUSPENDED');

    page.search.set('glow');
    page.setSort('business');
    req = flushList();
    expect(req.request.params.get('search')).toBe('glow');
    expect(req.request.params.get('sortBy')).toBe('businessName');
    expect(req.request.params.get('sortOrder')).toBe('ASC');
    expect(req.request.params.get('page')).toBe('1');
  });

  it('offers each tenant city once in the City filter, and filters by the chosen one', () => {
    const fixture = setup();
    flushCities([
      tenantRow({ id: 'adm_1', city: 'Pune' }),
      tenantRow({ id: 'adm_2', city: ' pune ' }),
      tenantRow({ id: 'adm_3', city: 'Bengaluru' }),
      tenantRow({ id: 'adm_4', city: null }),
    ]);
    flushList();
    flushSummary();
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(page.cities()).toEqual(['Bengaluru', 'Pune']);

    const select = fixture.nativeElement.querySelector(
      'select[aria-label="Filter by city"]',
    ) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent?.trim())).toEqual([
      'All cities',
      'Bengaluru',
      'Pune',
    ]);

    page.setCity('Pune');
    const req = flushList();
    expect(req.request.params.get('city')).toBe('Pune');
  });

  it('exports with the current filters', () => {
    const fixture = setup();
    flushList();
    flushSummary();
    const page = fixture.componentInstance;
    page.planCode.set('GROWTH');
    const saved = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    page.exportCsv();
    const req = http.expectOne((r) => r.url === `${base}/export`);
    expect(req.request.params.get('planCode')).toBe('GROWTH');
    expect(req.request.params.has('page')).toBe(false);
    req.flush(new Blob(['id\n']));
    expect(saved).toHaveBeenCalled();
    expect(page.toast()).toBe('Tenants exported to CSV');
  });

  it('opens the detail drawer for a clicked row', async () => {
    const fixture = setup();
    flushList();
    flushSummary();
    await fixture.whenStable();

    (fixture.nativeElement.querySelector('tbody tr.clickable') as HTMLElement).click();
    await fixture.whenStable();
    http.expectOne(`${base}/adm_1`).flush({ success: true, message: '', data: tenantDetail() });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-tenant-detail')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Lifetime paid');
  });

  it('disables Add tenant without edit access', async () => {
    const fixture = setup(false);
    flushList();
    flushSummary();
    await fixture.whenStable();
    const button = [...fixture.nativeElement.querySelectorAll('.page-actions button')].find(
      (b: HTMLElement) => b.textContent?.includes('Add tenant'),
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  describe('selection and bulk actions', () => {
    const rows = () => [
      tenantRow({
        id: 'adm_1',
        businessName: 'Glow Studio',
        email: 'asha@glow.in',
        status: 'ACTIVE',
      }),
      tenantRow({
        id: 'adm_2',
        businessName: 'Spa Nest',
        email: 'spa@nest.in',
        status: 'SUSPENDED',
      }),
    ];

    it('selects rows (and the whole page) and shows the bulk bar', async () => {
      const fixture = setup();
      flushList(rows());
      flushSummary();
      await fixture.whenStable();
      const c = fixture.componentInstance;

      c.toggle(c.tenants()[0]);
      expect(c.selectedCount()).toBe(1);
      expect(c.someOnPage()).toBe(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.bulk-bar')?.textContent).toContain('1 selected');

      c.togglePage();
      expect(c.allOnPage()).toBe(true);
      expect(c.bulkCount('suspend')).toBe(1);
      expect(c.bulkCount('activate')).toBe(1);
      c.togglePage();
      expect(c.selectedCount()).toBe(0);
    });

    it('exports only the selected tenants as one CSV', async () => {
      const fixture = setup();
      flushList(rows());
      flushSummary();
      const c = fixture.componentInstance;
      c.togglePage();
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();

      c.exportSelected();
      const first = http.expectOne((r) => r.url === `${base}/export`);
      expect(first.request.params.get('search')).toBe('asha@glow.in');
      first.flush(new Blob(['Business,Email\nGlow Studio,asha@glow.in\n']));
      await new Promise((r) => setTimeout(r));
      const second = http.expectOne((r) => r.url === `${base}/export`);
      expect(second.request.params.get('search')).toBe('spa@nest.in');
      second.flush(new Blob(['Business,Email\nSpa Nest,spa@nest.in\nOther,spa@nest.in.example\n']));
      await new Promise((r) => setTimeout(r));
      expect(click).toHaveBeenCalled();
      click.mockRestore();
    });

    it('joins per-tenant CSVs under one header', () => {
      const [a, b] = rows();
      expect(
        joinCsv([
          { row: a, text: 'H1,H2\r\nGlow,asha@glow.in\r\n' },
          { row: b, text: 'H1,H2\nSpa,spa@nest.in\nGlow,asha@glow.in\n' },
        ]),
      ).toBe('H1,H2\r\nGlow,asha@glow.in\r\nSpa,spa@nest.in\r\n');
    });

    it('suspends only the active ones, and keeps failures selected', async () => {
      const fixture = setup();
      flushList(rows());
      flushSummary();
      const c = fixture.componentInstance;
      c.togglePage();
      c.bulkAction.set('suspend');
      fixture.detectChanges();
      const bulk = fixture.debugElement.query((d) => d.componentInstance instanceof TenantBulk)
        .componentInstance as TenantBulk;
      expect(bulk.targets().map((r) => r.id)).toEqual(['adm_1']);

      bulk.run();
      http.expectNone(`${base}/adm_1/suspend`);
      bulk.form.controls.reason.setValue('Chargebacks');
      bulk.run();
      http
        .expectOne(`${base}/adm_1/suspend`)
        .flush({ success: false, message: 'Nope' }, { status: 409, statusText: 'Conflict' });
      expect(bulk.result()?.failed.map((f) => f.id)).toEqual(['adm_1']);
      expect([...c.selected().keys()]).toEqual(['adm_1']);
    });

    it('deletes several tenants with each one’s business name after DELETE is typed', async () => {
      const fixture = setup();
      flushList(rows());
      flushSummary();
      const c = fixture.componentInstance;
      c.togglePage();
      c.bulkAction.set('delete');
      fixture.detectChanges();
      const bulk = fixture.debugElement.query((d) => d.componentInstance instanceof TenantBulk)
        .componentInstance as TenantBulk;

      bulk.form.controls.reason.setValue('Duplicate test accounts');
      bulk.run();
      http.expectNone((r) => r.method === 'DELETE');
      bulk.form.controls.confirm.setValue('DELETE');
      bulk.run();
      const reqs = http.match((r) => r.method === 'DELETE');
      expect(reqs.map((r) => r.request.body)).toEqual([
        { confirmBusinessName: 'Glow Studio', reason: 'Duplicate test accounts' },
        { confirmBusinessName: 'Spa Nest', reason: 'Duplicate test accounts' },
      ]);
      reqs.forEach((r) => r.flush({ success: true, message: '', data: {} }));
      // Everything deleted: the list and counts reload and nothing stays selected.
      flushList([]);
      flushSummary();
      expect(c.selectedCount()).toBe(0);
    });
  });
});
