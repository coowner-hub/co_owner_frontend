import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';

import { PermissionArea, PermissionLevel, PermissionMap } from '../../core/models/api.model';
import { AuthService } from '../../core/services/auth.service';
import { PAGE_AREAS, canOpenPage, firstOpenPage, pageAccessGuard } from './super-admin-access';

const LEVELS: PermissionLevel[] = ['NONE', 'VIEW', 'EDIT', 'FULL'];

/** An AuthService stand-in whose can() reads a permission map, like the real one. */
function authWith(permissions: PermissionMap): AuthService {
  return {
    can: (area: PermissionArea, level: PermissionLevel = 'VIEW') =>
      LEVELS.indexOf(permissions[area] ?? 'NONE') >= LEVELS.indexOf(level),
  } as AuthService;
}

/** What a Support staff member typically gets: tenants, onboarding and tickets. */
const SUPPORT = authWith({ TENANTS: 'VIEW', TICKETS: 'EDIT', MESSAGING: 'VIEW' });

describe('super-admin page access', () => {
  it('lets Support open only the pages their permissions cover, plus My account', () => {
    const open = Object.keys(PAGE_AREAS).filter((page) => canOpenPage(SUPPORT, page));
    // View as tenant needs only Tenants VIEW: Support can open a shared token, not start one.
    expect(open).toEqual(['tenants', 'onboarding', 'messaging', 'tickets', 'view-as', 'account']);
  });

  it('gives a sub-page the same access as its section', () => {
    expect(canOpenPage(SUPPORT, 'messaging/campaigns/:id')).toBe(true);
    expect(canOpenPage(authWith({ TENANTS: 'VIEW' }), 'messaging/campaigns/:id')).toBe(false);
  });

  it('sends each user to the first page they may open', () => {
    expect(firstOpenPage(SUPPORT)).toBe('/super-admin/tenants');
    expect(firstOpenPage(authWith({ DASHBOARD: 'VIEW', TENANTS: 'FULL' }))).toBe(
      '/super-admin/dashboard',
    );
    expect(firstOpenPage(authWith({}))).toBe('/super-admin/account');
  });

  it('turns a blocked page away to the first open one, and lets an allowed page through', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: SUPPORT }],
    });
    const run = (path: string) =>
      TestBed.runInInjectionContext(() =>
        pageAccessGuard(
          { routeConfig: { path } } as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
        ),
      );

    const blocked = run('staff') as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(blocked)).toBe('/super-admin/tenants');
    expect(run('tickets')).toBe(true);
    expect(run('account')).toBe(true);
  });
});
