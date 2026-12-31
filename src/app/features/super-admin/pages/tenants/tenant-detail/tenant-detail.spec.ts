import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../../environments/environment';
import { AuthService } from '../../../../../core/services/auth.service';
import { TenantDetail as Detail } from '../../../models/tenant.model';
import { branchCard, subscription, tenantDetail } from '../tenant-fixtures';
import { TenantDetail, VIEW_AS_REASON } from './tenant-detail';
import { ViewAsService } from '../../../services/view-as.service';

const base = `${environment.apiUrl}/super-admin/tenants`;

describe('TenantDetail', () => {
  let http: HttpTestingController;

  async function setup(detail: Detail = tenantDetail(), can = true) {
    TestBed.configureTestingModule({
      imports: [TenantDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can: () => can } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(TenantDetail);
    fixture.componentRef.setInput('tenantId', detail.id);
    fixture.detectChanges();
    await fixture.whenStable();
    http.expectOne(`${base}/${detail.id}`).flush({ success: true, message: '', data: detail });
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http.verify());

  it('shows the profile and totals', async () => {
    const fixture = await setup();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Glow Studio');
    expect(text).toContain('27ABCDE1234F1Z5');
    expect(text).toContain('Pune, Maharashtra');
    expect(text).toContain('₹5,997');
  });

  it('needs a reason to suspend, then reloads and tells the list', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const changed = vi.fn();
    component.changed.subscribe(changed);

    component.askOwner('suspend');
    component.confirmOwner();
    http.expectNone(`${base}/adm_1/suspend`);

    component.reasonForm.setValue({ reason: 'Chargeback dispute' });
    component.confirmOwner();
    const req = http.expectOne(`${base}/adm_1/suspend`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ reason: 'Chargeback dispute' });
    req.flush({ success: true, message: '', data: {} });

    http
      .expectOne(`${base}/adm_1`)
      .flush({ success: true, message: '', data: tenantDetail({ status: 'SUSPENDED' }) });
    expect(changed).toHaveBeenCalled();
    expect(component.detail()?.status).toBe('SUSPENDED');
  });

  it('shows who created the tenant, linked to their actions in the audit log', async () => {
    const fixture = await setup(
      tenantDetail({ createdBy: { id: 'stf_9', name: 'Ko Owner Super Admin' } }),
    );
    const facts = [...fixture.nativeElement.querySelectorAll('.facts > div')] as HTMLElement[];
    const createdBy = facts.find(
      (f) => f.querySelector('dt')?.textContent?.trim() === 'Created by',
    );
    expect(createdBy?.textContent).toContain('Ko Owner Super Admin');
    const link = createdBy?.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/super-admin/audit?actorId=stf_9');
  });

  it('shows a dash when the API names no creator', async () => {
    const fixture = await setup(tenantDetail({ createdBy: null }));
    const facts = [...fixture.nativeElement.querySelectorAll('.facts > div')] as HTMLElement[];
    const createdBy = facts.find(
      (f) => f.querySelector('dt')?.textContent?.trim() === 'Created by',
    );
    expect(createdBy?.querySelector('dd')?.textContent?.trim()).toBe('—');
    expect(createdBy?.querySelector('a')).toBeNull();
  });

  it('shows the tenant and branch IDs, and offers no password reset', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const text = () => fixture.nativeElement.textContent as string;

    expect(text()).toContain('Tenant ID');
    expect(text()).toContain('adm_1');
    // Super admins don't set tenant passwords; owners use "Forgot password".
    expect(text()).not.toContain('Reset password');

    component.setTab('branches');
    http
      .expectOne(`${base}/adm_1/branches`)
      .flush({ success: true, message: '', data: tenantDetail().branches });
    await fixture.whenStable();
    expect(text()).toContain('Branch ID');
    expect(text()).toContain('br_1');
  });

  it('saves only the profile fields that changed, clearing empty ones to null', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    component.startEdit();
    component.editForm.controls.gstin.setValue('');
    component.editForm.controls.gstin.markAsDirty();
    component.editForm.controls.businessName.setValue('Glow Studio & Spa');
    component.editForm.controls.businessName.markAsDirty();
    component.saveProfile();

    const req = http.expectOne(`${base}/adm_1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ businessName: 'Glow Studio & Spa', gstin: null });
    req.flush({ success: true, message: '', data: {} });
    http.expectOne(`${base}/adm_1`).flush({ success: true, message: '', data: tenantDetail() });
    expect(component.editing()).toBe(false);
  });

  it('offers the right subscription actions for each branch state', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;

    const paid = branchCard();
    expect(c.canRenew(paid)).toBe(true);
    expect(c.canExtendTrial(paid)).toBe(false);
    expect(c.canCancelPlan(paid)).toBe(true);

    const trial = branchCard(
      {},
      { current: subscription({ status: 'TRIAL', billingCycle: 'TRIAL' }) },
    );
    expect(c.canRenew(trial)).toBe(false);
    expect(c.canExtendTrial(trial)).toBe(true);

    const prepaid = branchCard(
      {},
      { upcoming: subscription({ id: 'sub_2', changeType: 'RENEWAL' }) },
    );
    expect(c.canRenew(prepaid)).toBe(false);

    const lapsed = branchCard({}, { current: null, pastDue: subscription({ status: 'PAST_DUE' }) });
    expect(c.canRenew(lapsed)).toBe(true);
    expect(c.canExtendTrial(lapsed)).toBe(false);

    const cancelling = branchCard({}, { current: subscription({ cancelAtPeriodEnd: true }) });
    expect(c.canCancelPlan(cancelling)).toBe(false);
  });

  it('resumes a branch that cancels at period end', async () => {
    const detail = tenantDetail({
      branches: [branchCard({}, { current: subscription({ cancelAtPeriodEnd: true }) })],
    });
    const fixture = await setup(detail);
    fixture.componentInstance.setTab('branches');
    // The tab refreshes the branch cards from GET /tenants/{id}/branches.
    http
      .expectOne(`${base}/adm_1/branches`)
      .flush({ success: true, message: '', data: detail.branches });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Cancels on 1 Jan 2027');

    const keep = [...fixture.nativeElement.querySelectorAll('.link-btn')].find((b: HTMLElement) =>
      b.textContent?.includes('Keep it running'),
    ) as HTMLButtonElement;
    keep.click();
    const req = http.expectOne(`${base}/branches/br_1/subscription/resume`);
    expect(req.request.method).toBe('POST');
    req.flush({ success: true, message: '', data: {} });
    http.expectOne(`${base}/adm_1`).flush({ success: true, message: '', data: tenantDetail() });
  });

  it('loads notes when the tab opens and adds one', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    c.setTab('notes');
    http
      .expectOne((r) => r.url === `${base}/adm_1/notes`)
      .flush({
        success: true,
        message: '',
        data: [],
        meta: {
          page: 1,
          limit: 20,
          totalRecords: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });

    c.noteForm.setValue({ body: '  Wants yearly billing  ' });
    c.addNote();
    const req = http.expectOne(`${base}/adm_1/notes`);
    expect(req.request.body).toEqual({ body: 'Wants yearly billing' });
    req.flush({
      success: true,
      message: '',
      data: { id: 'n1', body: 'Wants yearly billing', createdAt: '', author: null },
    });
    http
      .expectOne((r) => r.url === `${base}/adm_1/notes` && r.method === 'GET')
      .flush({
        success: true,
        message: '',
        data: [
          {
            id: 'n1',
            body: 'Wants yearly billing',
            createdAt: '2026-12-22T10:00:00Z',
            author: { id: 's', name: 'Priya', platformRole: 'SUPPORT' },
          },
        ],
        meta: {
          page: 1,
          limit: 20,
          totalRecords: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Wants yearly billing');
    expect(c.detail()?.noteCount).toBe(1);
  });

  it('hides account actions without full access', async () => {
    const fixture = await setup(tenantDetail(), false);
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Suspend tenant');
    expect(text).not.toContain('Reset password');
    expect(text).not.toContain('Edit details');
  });

  it('views the tenant’s full details from GET /tenants/{id}, with no session', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;

    component.viewAsTenant();
    const req = http.expectOne(`${base}/adm_1`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, message: '', data: tenantDetail() });
    await fixture.whenStable();
    fixture.detectChanges();

    http.expectNone(`${base}/adm_1/impersonate`);
    expect(component.snapshot()?.id).toBe('adm_1');
    const panel = fixture.nativeElement.querySelector('.snapshot') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.textContent).toContain('Viewing as');
    expect(panel.textContent).toContain('27ABCDE1234F1Z5');
    expect(panel.textContent).toContain('Branches');

    component.snapshot.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.snapshot')).toBeNull();
  });

  it('exports this tenant as CSV from the tenants export', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();

    component.exportData();
    const req = http.expectOne((r) => r.url === `${base}/export`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('search')).toBe(component.detail()?.email);
    req.flush(new Blob(['id,name'], { type: 'text/csv' }));
    expect(click).toHaveBeenCalled();
    expect(component.exporting()).toBe(false);
    click.mockRestore();
  });

  it('deletes a tenant only after the business name is typed and a reason given', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const changed = vi.fn();
    const closed = vi.fn();
    component.changed.subscribe(changed);
    component.closed.subscribe(closed);
    const name = component.deleteName();

    component.askDelete();
    component.deleteForm.setValue({ confirmName: 'wrong', reason: 'Closed their business' });
    component.confirmDelete();
    http.expectNone(`${base}/adm_1`);

    component.deleteForm.setValue({ confirmName: name, reason: 'short' });
    component.confirmDelete();
    http.expectNone(`${base}/adm_1`);

    component.deleteForm.setValue({ confirmName: ` ${name} `, reason: 'Closed their business' });
    component.confirmDelete();
    const req = http.expectOne(`${base}/adm_1`);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({
      confirmBusinessName: name,
      reason: 'Closed their business',
    });
    req.flush({ success: true, message: '', data: {} });
    expect(changed).toHaveBeenCalled();
    expect(closed).toHaveBeenCalled();
  });

  it('sends a branch a payment reminder', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    const branch = c.detail()!.branches[0];
    c.openBilling(branch, 'remind');
    c.remindChannel.set('WHATSAPP');
    c.sendReminder();
    const req = http.expectOne(`${environment.apiUrl}/super-admin/billing/branches/br_1/remind`);
    expect(req.request.body).toEqual({ channel: 'WHATSAPP' });
    req.flush({ success: true, message: '', data: { reminders: [], skipped: [] } });
    expect(c.billingPanel()).toBeNull();
  });

  it('sets up autopay for a trial branch with a plan, then cancels it', async () => {
    const trial = branchCard(
      {},
      { current: subscription({ status: 'TRIAL', billingCycle: 'TRIAL' }) },
    );
    const fixture = await setup(tenantDetail({ branches: [trial] }));
    const c = fixture.componentInstance;
    const billing = `${environment.apiUrl}/super-admin/billing/branches/br_1/autopay`;

    c.openBilling(trial, 'autopay');
    http.expectOne(billing).flush({
      success: true,
      message: '',
      data: { razorpayConfigured: true, current: null, history: [] },
    });
    expect(c.autopayNeedsPlan(trial)).toBe(true);
    c.autopayForm.setValue({ planCode: 'GROWTH', billingCycle: 'YEARLY' });
    c.setupAutopay();
    const setupReq = http.expectOne((r) => r.url === billing && r.method === 'POST');
    expect(setupReq.request.body).toEqual({ planCode: 'GROWTH', billingCycle: 'YEARLY' });
    const mandate = {
      id: 'sub_1',
      branchId: 'br_1',
      status: 'CREATED',
      authorizationUrl: 'https://rzp.io/a',
    };
    setupReq.flush({ success: true, message: '', data: mandate });
    http
      .expectOne((r) => r.url === billing && r.method === 'GET')
      .flush({
        success: true,
        message: '',
        data: { razorpayConfigured: true, current: mandate, history: [] },
      });
    expect(c.autopay()?.current?.authorizationUrl).toBe('https://rzp.io/a');

    c.autopayCancelling.set(true);
    c.autopayCancelForm.setValue({ reason: 'Wrong plan' });
    c.cancelAutopay();
    const cancel = http.expectOne(`${billing}/cancel`);
    expect(cancel.request.body).toEqual({ reason: 'Wrong plan' });
    cancel.flush({ success: true, message: '', data: { ...mandate, status: 'CANCELLED' } });
    http
      .expectOne((r) => r.url === billing && r.method === 'GET')
      .flush({
        success: true,
        message: '',
        data: {
          razorpayConfigured: true,
          current: null,
          history: [{ ...mandate, status: 'CANCELLED' }],
        },
      });
  });

  it('lists view-as sessions, starts one and ends it', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    c.setTab('sessions');
    const later = new Date(Date.now() + 10 * 60_000).toISOString();
    http.expectOne(`${base}/adm_1/impersonations`).flush({
      success: true,
      message: '',
      data: [
        {
          id: 'imp_1',
          staff: { name: 'Arjun' },
          reason: 'Audit',
          createdAt: '2026-12-20T09:00:00Z',
          expiresAt: '2026-12-20T09:15:00Z',
          endedAt: '2026-12-20T09:05:00Z',
        },
      ],
    });
    expect(c.sessions()?.[0].active).toBe(false);

    c.startSession();
    const start = http.expectOne(`${base}/adm_1/impersonate`);
    expect(start.request.body).toEqual({ reason: VIEW_AS_REASON });
    start.flush({
      success: true,
      message: '',
      data: { accessToken: 'tok_abc', impersonation: { id: 'imp_2', expiresAt: later } },
    });
    http.expectOne(`${base}/adm_1/impersonations`).flush({
      success: true,
      message: '',
      data: [{ id: 'imp_2', staff: { name: 'Me' }, reason: VIEW_AS_REASON, expiresAt: later }],
    });
    expect(c.viewAs()?.accessToken).toBe('tok_abc');
    expect(c.sessions()?.[0].active).toBe(true);
    // The live row can copy its token while this browser holds it; other sessions can't.
    expect(c.tokenFor('imp_2')).toBe('tok_abc');
    expect(c.tokenFor('imp_1')).toBeNull();
    // Creating a session only shows its token; it does not open View as tenant.
    expect(TestBed.inject(ViewAsService).session()).toBeNull();

    c.endSession('imp_2');
    http
      .expectOne(`${base}/impersonations/imp_2/end`)
      .flush({ success: true, message: '', data: {} });
    http.expectOne(`${base}/adm_1/impersonations`).flush({ success: true, message: '', data: [] });
    expect(c.viewAs()).toBeNull();
    expect(c.tokenFor('imp_2')).toBeNull();
  });
});
