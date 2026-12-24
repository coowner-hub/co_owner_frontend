import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { RolePermissions, StaffMember } from '../../models/staff.model';
import { Staff } from './staff';
import { generatePassword } from '../../../../shared/utils/password';

const api = environment.apiUrl;

function member(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    id: 'stf_2',
    name: 'Priya Nair',
    email: 'priya@koowner.com',
    phone: null,
    platformRole: 'SUPPORT',
    status: 'ACTIVE',
    statusReason: null,
    mustChangePassword: false,
    lastLoginAt: null,
    lastActiveAt: null,
    createdAt: '2026-01-10T10:00:00Z',
    updatedAt: '2026-01-10T10:00:00Z',
    createdBy: null,
    ...overrides,
  };
}

const roles: RolePermissions = {
  roles: [
    { value: 'SUPER_ADMIN', label: 'Super admin' },
    { value: 'SUPPORT', label: 'Support' },
  ],
  levels: ['NONE', 'VIEW', 'EDIT', 'FULL'],
  areas: [
    {
      value: 'STAFF',
      label: 'Staff',
      permissions: { SUPER_ADMIN: 'FULL', FINANCE: 'NONE', SUPPORT: 'NONE', READ_ONLY: 'NONE' },
    },
  ],
};

const meta = {
  page: 1,
  limit: 20,
  totalRecords: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

describe('Staff', () => {
  let http: HttpTestingController;

  function create(canManage = true): Staff {
    TestBed.configureTestingModule({
      imports: [Staff],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { can: () => canManage, currentUser: { id: 'stf_1' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Staff);
    fixture.detectChanges();

    http
      .expectOne((r) => r.url === `${api}/super-admin/staff`)
      .flush({ success: true, message: 'ok', data: [member()], meta });
    http
      .expectOne(`${api}/super-admin/staff/roles`)
      .flush({ success: true, message: 'ok', data: roles });
    return fixture.componentInstance;
  }

  afterEach(() => http.verify());

  it('loads the staff list and the permission matrix', () => {
    const page = create();
    expect(page.staff().map((s) => s.name)).toEqual(['Priya Nair']);
    expect(page.rolePermissions()?.areas[0].label).toBe('Staff');
    expect(page.loading()).toBe(false);
  });

  it('sends filters and resets to page 1', () => {
    const page = create();
    page.setRoleFilter('FINANCE');
    const req = http.expectOne((r) => r.url === `${api}/super-admin/staff`);
    expect(req.request.params.get('platformRole')).toBe('FINANCE');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.has('search')).toBe(false);
    req.flush({ success: true, message: 'ok', data: [], meta: { ...meta, totalRecords: 0 } });
    expect(page.staff()).toEqual([]);
  });

  it('creates a staff member and shows the temporary password once', () => {
    const page = create();
    page.openCreate();
    page.createForm.patchValue({
      name: 'Asha Rao',
      email: 'Asha@Koowner.com',
      platformRole: 'FINANCE',
    });
    const password = page.createForm.controls.initialPassword.value;
    page.create();

    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${api}/super-admin/staff`);
    expect(req.request.body).toEqual({
      name: 'Asha Rao',
      email: 'asha@koowner.com',
      platformRole: 'FINANCE',
      initialPassword: password,
    });
    req.flush({
      success: true,
      message: 'Created',
      data: member({ id: 'stf_3', name: 'Asha Rao', platformRole: 'FINANCE' }),
    });

    expect(page.created()?.password).toBe(password);
    // The list reloads to include the new member.
    http
      .expectOne((r) => r.method === 'GET' && r.url === `${api}/super-admin/staff`)
      .flush({ success: true, message: 'ok', data: [], meta });
  });

  it('shows the API message when a role change is refused', () => {
    const page = create();
    const target = page.staff()[0];
    page.open(target);
    page.changeRole(target, 'READ_ONLY');

    http
      .expectOne(`${api}/super-admin/staff/stf_2`)
      .flush(
        { success: false, message: 'The last active super admin cannot be demoted' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(page.toast()).toBe('The last active super admin cannot be demoted');
    expect(page.toastError()).toBe(true);
    expect(page.staff()[0].platformRole).toBe('SUPPORT');
  });

  it('needs a reason before suspending', () => {
    const page = create();
    const target = page.staff()[0];
    page.open(target);
    page.askStatusChange('suspend');
    page.confirmStatusChange(target);
    http.expectNone(`${api}/super-admin/staff/stf_2/suspend`);

    page.reasonForm.setValue({ reason: 'Left the company' });
    page.confirmStatusChange(target);
    const req = http.expectOne(`${api}/super-admin/staff/stf_2/suspend`);
    expect(req.request.body).toEqual({ reason: 'Left the company' });
    req.flush({
      success: true,
      message: 'ok',
      data: member({ status: 'SUSPENDED', statusReason: 'Left the company' }),
    });
    expect(page.staff()[0].status).toBe('SUSPENDED');
  });

  it('makes passwords that pass the API strength rule', () => {
    for (let i = 0; i < 20; i++) {
      expect(generatePassword()).toMatch(
        /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/,
      );
    }
  });
});
