import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { Industry } from '../../../models/industry.model';
import { plan } from '../tenant-fixtures';
import { TenantCreate, createdId } from './tenant-create';

const base = `${environment.apiUrl}/super-admin/tenants`;

const salon: Industry = {
  id: 'ind_1',
  code: 'SALON',
  name: 'Salon',
  description: null,
  terminology: {},
  sortOrder: 1,
  isActive: true,
  createdAt: '',
  updatedAt: '',
  tenantCount: 0,
  modules: [],
};

describe('TenantCreate', () => {
  let http: HttpTestingController;

  async function setup() {
    TestBed.configureTestingModule({
      imports: [TenantCreate],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(TenantCreate);
    fixture.componentRef.setInput('industries', [salon]);
    fixture.componentRef.setInput('plans', [
      plan(),
      plan({ id: 'pln_0', code: 'FREE', name: 'Free', monthlyPrice: '0', yearlyPrice: null }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function fillOwner(c: TenantCreate) {
    c.form.patchValue({
      name: 'Asha Rao',
      email: 'Asha@Glow.in',
      phone: '9876543210',
      businessName: 'Glow Studio',
      businessType: 'SALON',
    });
    c.branch.patchValue({
      addressLine: '12 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
    });
  }

  afterEach(() => http.verify());

  it('generates a strong temporary password', async () => {
    const fixture = await setup();
    expect(fixture.componentInstance.form.controls.initialPassword.valid).toBe(true);
  });

  it('won’t send until the required details are filled in', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    c.submit();
    http.expectNone(base);
    expect(c.formError()).toContain('missing');

    fillOwner(c);
    c.submit();
    http.expectNone(base); // still no plan chosen
    expect(c.subscription.errors?.['planRequired']).toBe(true);
  });

  it('creates a tenant on a paid plan with the payment details', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    fillOwner(c);
    c.subscription.patchValue({
      planCode: 'GROWTH',
      billingCycle: 'YEARLY',
      paymentMethod: 'UPI',
      referenceNo: 'UTR42',
    });
    const created = vi.fn();
    c.created.subscribe(created);

    c.submit();
    const req = http.expectOne(base);
    const body = req.request.body;
    expect(body).toMatchObject({
      name: 'Asha Rao',
      email: 'asha@glow.in',
      businessType: 'SALON',
      branchName: 'Main branch',
      branchCode: 'MAIN',
      addressLine: '12 MG Road',
      pincode: '411001',
      startTrial: false,
      planCode: 'GROWTH',
      billingCycle: 'YEARLY',
      paymentStatus: 'SUCCESS',
      paymentMethod: 'UPI',
      referenceNo: 'UTR42',
    });
    expect(body.area).toBeUndefined();
    expect(body.gstin).toBeUndefined();

    req.flush(
      { success: true, message: '', data: { admin: { id: 'adm_9' } } },
      { status: 201, statusText: 'Created' },
    );
    await fixture.whenStable();
    expect(created).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'adm_9', email: 'asha@glow.in' }),
    );
    expect(fixture.nativeElement.textContent).toContain(body.initialPassword);
  });

  it('sends only startTrial for a trial and no payment for a free plan', async () => {
    const fixture = await setup();
    const c = fixture.componentInstance;
    fillOwner(c);
    c.subscription.patchValue({ mode: 'TRIAL' });
    c.submit();
    let req = http.expectOne(base);
    expect(req.request.body.startTrial).toBe(true);
    expect(req.request.body.planCode).toBeUndefined();
    req.flush(
      {
        success: false,
        message: 'Validation failed',
        errors: [{ field: 'email', message: 'Email already in use' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();
    expect(c.fieldErrors()['email']).toBe('Email already in use');
    expect(fixture.nativeElement.textContent).toContain('Email already in use');

    c.subscription.patchValue({ mode: 'PLAN', planCode: 'FREE' });
    c.submit();
    req = http.expectOne(base);
    expect(req.request.body.planCode).toBe('FREE');
    expect(req.request.body.paymentStatus).toBeUndefined();
    req.flush({ success: true, message: '', data: { id: 'adm_10' } });
  });

  it('finds the new tenant’s ID in the untyped reply', () => {
    expect(createdId({ admin: { id: 'a' } })).toBe('a');
    expect(createdId({ user: { id: 'u' }, branch: { id: 'b' } })).toBe('u');
    expect(createdId({ id: 'root' })).toBe('root');
    expect(createdId({ branch: { id: 'b' } })).toBeNull();
    expect(createdId(null)).toBeNull();
  });
});
