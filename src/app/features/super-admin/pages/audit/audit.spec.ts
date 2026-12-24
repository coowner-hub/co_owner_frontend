import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuditLogEntry } from '../../models/audit.model';
import { Audit } from './audit';

const api = environment.apiUrl;
const listUrl = `${api}/super-admin/audit-logs`;
const meta = {
  page: 1,
  limit: 25,
  totalRecords: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

function entry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: 'aud_1',
    createdAt: '2026-12-18T09:02:00Z',
    actor: { id: 'stf_1', name: 'Priya Nair', email: 'priya@koowner.com', platformRole: 'SUPPORT' },
    action: 'PLAN_UPDATED',
    actionLabel: 'Plan updated',
    entity: 'Plan',
    entityId: 'pln_1',
    targetLabel: 'Starter',
    summary: null,
    changes: { monthlyPrice: { from: 1800, to: 2000 } },
    metadata: null,
    adminId: null,
    branchId: null,
    ipAddress: '103.48.6.12',
    userAgent: null,
    ...overrides,
  };
}

describe('Audit', () => {
  let http: HttpTestingController;

  function create(query: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      imports: [Audit],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Audit);
    fixture.detectChanges();
    const list = http.expectOne((r) => r.url === listUrl);
    http.expectOne(`${listUrl}/filters`).flush({
      success: true,
      message: 'ok',
      data: { actions: [{ value: 'PLAN_UPDATED', label: 'Plan updated' }], staff: [] },
    });
    return { page: fixture.componentInstance, list };
  }

  afterEach(() => http.verify());

  it('loads the last 7 days by default', () => {
    const { page, list } = create();
    const from = new Date(list.request.params.get('from')!).getTime();
    expect(Math.round((Date.now() - from) / 86_400_000)).toBe(7);
    expect(list.request.params.get('page')).toBe('1');
    list.flush({ success: true, message: 'ok', data: [entry()], meta });

    expect(page.entries().length).toBe(1);
    expect(page.filterOptions().actions[0].label).toBe('Plan updated');
  });

  it('opens pre-filtered from a link, over all time', () => {
    const { page, list } = create({
      action: 'FLAG_RULE_CHANGED',
      adminId: 'adm_9',
      tenant: 'Glow Studio',
    });
    expect(list.request.params.get('action')).toBe('FLAG_RULE_CHANGED');
    expect(list.request.params.get('adminId')).toBe('adm_9');
    expect(list.request.params.has('from')).toBe(false);
    list.flush({ success: true, message: 'ok', data: [], meta: { ...meta, totalRecords: 0 } });

    page.clearTenant();
    const next = http.expectOne((r) => r.url === listUrl);
    expect(next.request.params.has('adminId')).toBe(false);
    expect(page.tenantLabel()).toBe('');
    next.flush({ success: true, message: 'ok', data: [], meta });
  });

  it('describes who did what, and masks IP addresses', () => {
    const { page, list } = create();
    list.flush({ success: true, message: 'ok', data: [], meta });

    expect(page.who(entry())).toBe('Priya (Support)');
    expect(page.who(entry({ actor: null }))).toBe('System');
    expect(page.change(entry())).toBe('monthlyPrice: 1800 → 2000');
    expect(page.change(entry({ summary: 'Price raised' }))).toBe('Price raised');
    expect(page.maskIp('103.48.6.12')).toBe('103.x.x.12');
    expect(page.maskIp('::ffff:10.0.0.4')).toBe('10.x.x.4');
    expect(page.tone('TENANT_SUSPENDED')).toBe('danger');
    expect(page.tone('PAYMENT_VERIFIED')).toBe('success');
  });

  it('exports with the current filters, then refreshes', () => {
    const { page, list } = create();
    list.flush({ success: true, message: 'ok', data: [], meta });
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });

    page.set('action', 'PLAN_UPDATED');
    http
      .expectOne((r) => r.url === listUrl)
      .flush({ success: true, message: 'ok', data: [], meta });

    page.exportCsv();
    const exportReq = http.expectOne((r) => r.url === `${listUrl}/export`);
    expect(exportReq.request.params.get('action')).toBe('PLAN_UPDATED');
    expect(exportReq.request.params.has('page')).toBe(false);
    exportReq.flush(new Blob(['a,b']));

    expect(createObjectURL).toHaveBeenCalled();
    http
      .expectOne((r) => r.url === listUrl)
      .flush({ success: true, message: 'ok', data: [], meta });
  });
});
