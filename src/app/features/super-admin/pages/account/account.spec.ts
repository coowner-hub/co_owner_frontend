import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthSession } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { Account, deviceName } from './account';

const SESSIONS: AuthSession[] = [
  {
    sessionId: 's_old',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
    ipAddress: '10.0.0.2',
    createdAt: '2026-12-01T10:00:00Z',
    expiresAt: '2026-12-31T10:00:00Z',
    isCurrentSession: false,
  },
  {
    sessionId: 's_me',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36',
    ipAddress: '10.0.0.1',
    createdAt: '2026-12-23T09:00:00Z',
    expiresAt: '2027-01-22T09:00:00Z',
    isCurrentSession: true,
  },
];

describe('Account', () => {
  function setup() {
    const auth = {
      currentUser: {
        id: 'u1',
        name: 'Priya Shah',
        email: 'priya@example.com',
        role: 'SUPER_ADMIN',
        platformRole: 'SUPPORT',
        status: 'ACTIVE',
        mustChangePassword: false,
      },
      loadMe: vi.fn(() => of(null)),
      sessions: vi.fn(() => of(SESSIONS)),
      revokeSession: vi.fn(() => of(undefined)),
      logoutAll: vi.fn(() => of(undefined)),
      clearSession: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [Account],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Account);
    fixture.detectChanges();
    return { fixture, auth, navigate };
  }

  it('lists signed-in devices with this one first', () => {
    const { fixture } = setup();
    const c = fixture.componentInstance;
    expect(c.sessions()?.map((s) => s.sessionId)).toEqual(['s_me', 's_old']);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Chrome on Windows');
    expect(text).toContain('This device');
    expect(c.roleLabel()).toBe('Support');
  });

  it('revokes another device and reloads the list', () => {
    const { fixture, auth, navigate } = setup();
    fixture.componentInstance.revoke(SESSIONS[0]);
    expect(auth.revokeSession).toHaveBeenCalledWith('s_old');
    expect(auth.sessions).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('signs out everywhere and goes to the login page', () => {
    const { fixture, auth, navigate } = setup();
    fixture.componentInstance.signOutEverywhere();
    expect(auth.logoutAll).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/auth/login');
  });

  it('has no change-password form', () => {
    const { fixture } = setup();
    expect(fixture.nativeElement.textContent).not.toContain('Change password');
    expect(fixture.nativeElement.querySelector('input[type="password"]')).toBeNull();
  });

  it('names devices from their user agent', () => {
    expect(deviceName(null)).toBe('Unknown device');
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Firefox/121.0')).toBe(
      'Firefox on macOS',
    );
    expect(deviceName('PostmanRuntime/7.36')).toBe('API client');
  });
});
