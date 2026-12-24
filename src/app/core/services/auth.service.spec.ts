import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../environments/environment';
import { AuthUser } from '../models/auth.model';
import { AuthService } from './auth.service';

const api = environment.apiUrl;

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'stf_1',
    name: 'Aarav Mehta',
    email: 'aarav@koowner.com',
    role: 'SUPER_ADMIN',
    status: 'ACTIVE',
    mustChangePassword: false,
    ...overrides,
  };
}

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function login(u: AuthUser): void {
    auth.login({ email: u.email, password: 'x' }).subscribe();
    http
      .expectOne(`${api}/auth/super-admin/login`)
      .flush({
        success: true,
        message: 'ok',
        data: { accessToken: 't', tokenType: 'Bearer', expiresIn: 900, user: u },
      });
  }

  it('checks permission levels from the permission map', () => {
    login(user({ platformRole: 'FINANCE', permissions: { STAFF: 'VIEW', BILLING: 'FULL' } }));
    expect(auth.can('STAFF', 'VIEW')).toBe(true);
    expect(auth.can('STAFF', 'FULL')).toBe(false);
    expect(auth.can('BILLING', 'EDIT')).toBe(true);
    expect(auth.can('TENANTS')).toBe(false);
  });

  it('loads permissions from /auth/me when sign-in returns none', () => {
    login(user({ platformRole: 'SUPPORT' }));
    http.expectOne(`${api}/auth/me`).flush({
      success: true,
      message: 'ok',
      data: {
        user: {
          id: 'stf_1',
          role: 'SUPER_ADMIN',
          platformRole: 'SUPPORT',
          permissions: { STAFF: 'NONE', TENANTS: 'EDIT' },
        },
      },
    });
    expect(auth.can('TENANTS', 'EDIT')).toBe(true);
    expect(auth.can('STAFF', 'FULL')).toBe(false);
  });

  it('gives the platform super admin full access when no permission map is available', () => {
    login(user());
    http
      .expectOne(`${api}/auth/me`)
      .flush({ success: false, message: 'nope' }, { status: 500, statusText: 'Error' });
    expect(auth.can('STAFF', 'FULL')).toBe(true);
  });

  it('grants nothing to a non-super-admin without a permission map', () => {
    login(user({ platformRole: 'READ_ONLY' }));
    http
      .expectOne(`${api}/auth/me`)
      .flush({ success: false, message: 'nope' }, { status: 500, statusText: 'Error' });
    expect(auth.can('STAFF', 'VIEW')).toBe(false);
  });
});
