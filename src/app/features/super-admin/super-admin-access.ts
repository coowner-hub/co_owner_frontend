import { inject } from '@angular/core';
import { CanActivateFn, RedirectFunction, Router } from '@angular/router';

import { PermissionArea } from '../../core/models/api.model';
import { AuthService } from '../../core/services/auth.service';

/**
 * The permission area each super-admin page needs (at least VIEW), in sidebar order.
 * `null` means anyone signed in may open it. The sidebar hides the rest and the route guard
 * turns them away, so a Support or Finance user never lands on a page of 403 errors.
 */
export const PAGE_AREAS: Readonly<Record<string, PermissionArea | null>> = {
  dashboard: 'DASHBOARD',
  tenants: 'TENANTS',
  onboarding: 'TENANTS',
  plans: 'BILLING',
  billing: 'BILLING',
  messaging: 'MESSAGING',
  tickets: 'TICKETS',
  'view-as': 'TENANTS',
  industries: 'FEATURE_FLAGS',
  audit: 'AUDIT_LOG',
  staff: 'STAFF',
  account: null,
};

/**
 * True if the signed-in staff member may open `page` (a path under /super-admin). A sub-page
 * such as `messaging/campaigns/:id` needs the same access as its section.
 */
export function canOpenPage(auth: AuthService, page: string): boolean {
  const area = PAGE_AREAS[page.split('/')[0]];
  return area === undefined || area === null || auth.can(area, 'VIEW');
}

/** The first page in the sidebar this staff member may open; My account always qualifies. */
export function firstOpenPage(auth: AuthService): string {
  const page = Object.keys(PAGE_AREAS).find((p) => canOpenPage(auth, p)) ?? 'account';
  return `/super-admin/${page}`;
}

/** Sends `/super-admin` to the first page the user may open (the dashboard for a super admin). */
export const superAdminHome: RedirectFunction = () => firstOpenPage(inject(AuthService));

/** Turns away a page the user has no access to, to the first page they may open. */
export const pageAccessGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  return canOpenPage(auth, route.routeConfig?.path ?? '')
    ? true
    : inject(Router).parseUrl(firstOpenPage(auth));
};
