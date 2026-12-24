import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { branchCard, plan } from '../tenant-fixtures';
import { BranchEditor, branchValues } from './branch-editor';

const base = `${environment.apiUrl}/super-admin/tenants`;

const empty = {
  branchName: '',
  branchCode: '',
  addressLine: '',
  area: '',
  city: '',
  state: '',
  pincode: '',
  branchPhone: '',
  branchGstin: '',
};

describe('BranchEditor', () => {
  let http: HttpTestingController;

  async function setup(branch: ReturnType<typeof branchCard> | null, trialAvailable = false) {
    TestBed.configureTestingModule({
      imports: [BranchEditor],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BranchEditor);
    fixture.componentRef.setInput('adminId', 'adm_1');
    fixture.componentRef.setInput('branch', branch);
    fixture.componentRef.setInput('plans', [plan()]);
    fixture.componentRef.setInput('trialAvailable', trialAvailable);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http?.verify());

  it('reads the address from the branch detail, whatever its field names', () => {
    expect(
      branchValues(
        { branch: { name: 'Main', code: 'MAIN', address: '1 Road', phone: '9999999999' } },
        empty,
      ),
    ).toMatchObject({
      branchName: 'Main',
      branchCode: 'MAIN',
      addressLine: '1 Road',
      branchPhone: '9999999999',
    });
    expect(
      branchValues({ branchName: 'East', addressLine: '2 Lane', pincode: '411001' }, empty),
    ).toMatchObject({
      branchName: 'East',
      addressLine: '2 Lane',
      pincode: '411001',
    });
  });

  it('edits a branch, sending only the changed fields', async () => {
    const fixture = await setup(branchCard());
    http.expectOne(`${base}/branches/br_1`).flush({
      success: true,
      message: '',
      data: {
        branchName: 'Main branch',
        branchCode: 'MAIN',
        addressLine: '12 MG Road',
        area: 'Camp',
        city: 'Pune',
      },
    });
    const c = fixture.componentInstance;
    expect(c.form.controls.addressLine.value).toBe('12 MG Road');

    c.form.controls.area.setValue('');
    c.form.controls.area.markAsDirty();
    c.form.controls.branchCode.setValue('main-2');
    c.form.controls.branchCode.markAsDirty();
    const done = vi.fn();
    c.done.subscribe(done);
    c.submit();

    const req = http.expectOne(`${base}/branches/br_1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ area: null, branchCode: 'MAIN-2' });
    req.flush({ success: true, message: '', data: {} });
    expect(done).toHaveBeenCalledWith('Main branch saved');
  });

  it('adds a branch on the free trial when the tenant still has one', async () => {
    const fixture = await setup(null, true);
    const c = fixture.componentInstance;
    expect(c.subscription.controls.mode.value).toBe('TRIAL');
    c.form.patchValue({ branchName: 'Koregaon Park', branchCode: 'kp' });
    c.submit();
    const req = http.expectOne(`${base}/adm_1/branches`);
    expect(req.request.body).toEqual({
      branchName: 'Koregaon Park',
      branchCode: 'KP',
      startTrial: true,
    });
    req.flush({ success: true, message: '', data: {} });
  });

  it('starts on a plan when the trial is used up', async () => {
    const fixture = await setup(null, false);
    expect(fixture.componentInstance.subscription.controls.mode.value).toBe('PLAN');
    const trialRadio = fixture.nativeElement.querySelector(
      'input[value="TRIAL"]',
    ) as HTMLInputElement;
    expect(trialRadio.disabled).toBe(true);
  });
});
