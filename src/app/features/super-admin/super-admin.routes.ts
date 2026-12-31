import { Routes } from '@angular/router';

import { Dashboard } from './pages/dashboard/dashboard';
import { Tenants } from './pages/tenants/tenants';
import { Onboarding } from './pages/onboarding/onboarding';
import { Plans } from './pages/plans/plans';
import { Billing } from './pages/billing/billing';
import { Messaging } from './pages/messaging/messaging';
import { CampaignReview } from './pages/messaging/campaign-review/campaign-review';
import { Tickets } from './pages/tickets/tickets';
import { ViewAs } from './pages/view-as/view-as';
import { Industries } from './pages/industries/industries';
import { Audit } from './pages/audit/audit';
import { Staff } from './pages/staff/staff';
import { Account } from './pages/account/account';
import { pageAccessGuard, superAdminHome } from './super-admin-access';

export const SUPER_ADMIN_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: superAdminHome },
  // Overview
  {
    path: 'dashboard',
    component: Dashboard,
    canActivate: [pageAccessGuard],
    title: 'Dashboard · Koowner',
  },
  {
    path: 'tenants',
    component: Tenants,
    canActivate: [pageAccessGuard],
    title: 'Tenants · Koowner',
  },
  {
    path: 'onboarding',
    component: Onboarding,
    canActivate: [pageAccessGuard],
    title: 'Onboarding · Koowner',
  },
  // Revenue
  {
    path: 'plans',
    component: Plans,
    canActivate: [pageAccessGuard],
    title: 'Plans & free trial · Koowner',
  },
  {
    path: 'billing',
    component: Billing,
    canActivate: [pageAccessGuard],
    title: 'Billing · Koowner',
  },
  // Operations
  {
    path: 'messaging',
    component: Messaging,
    canActivate: [pageAccessGuard],
    title: 'Messaging & health · Koowner',
  },
  {
    path: 'messaging/campaigns/:id',
    component: CampaignReview,
    canActivate: [pageAccessGuard],
    title: 'Review campaign · Koowner',
  },
  {
    path: 'tickets',
    component: Tickets,
    canActivate: [pageAccessGuard],
    title: 'Tickets · Koowner',
  },
  {
    path: 'view-as',
    component: ViewAs,
    canActivate: [pageAccessGuard],
    title: 'View as tenant · Koowner',
  },
  // Product
  {
    path: 'industries',
    component: Industries,
    canActivate: [pageAccessGuard],
    title: 'Industries & flags · Koowner',
  },
  // Admin
  { path: 'audit', component: Audit, canActivate: [pageAccessGuard], title: 'Audit log · Koowner' },
  {
    path: 'staff',
    component: Staff,
    canActivate: [pageAccessGuard],
    title: 'Staff & roles · Koowner',
  },
  {
    path: 'account',
    component: Account,
    canActivate: [pageAccessGuard],
    title: 'My account · Koowner',
  },
];
