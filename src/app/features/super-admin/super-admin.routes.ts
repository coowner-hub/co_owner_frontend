import { Routes } from '@angular/router';

import { Dashboard } from './pages/dashboard/dashboard';
import { Tenants } from './pages/tenants/tenants';
import { Onboarding } from './pages/onboarding/onboarding';
import { Plans } from './pages/plans/plans';
import { Billing } from './pages/billing/billing';
import { Messaging } from './pages/messaging/messaging';
import { Tickets } from './pages/tickets/tickets';
import { Industries } from './pages/industries/industries';
import { Audit } from './pages/audit/audit';
import { Staff } from './pages/staff/staff';
import { Account } from './pages/account/account';

export const SUPER_ADMIN_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  // Overview
  { path: 'dashboard', component: Dashboard, title: 'Dashboard · Koowner' },
  { path: 'tenants', component: Tenants, title: 'Tenants · Koowner' },
  { path: 'onboarding', component: Onboarding, title: 'Onboarding · Koowner' },
  // Revenue
  { path: 'plans', component: Plans, title: 'Plans & free trial · Koowner' },
  { path: 'billing', component: Billing, title: 'Billing · Koowner' },
  // Operations
  { path: 'messaging', component: Messaging, title: 'Messaging & health · Koowner' },
  { path: 'tickets', component: Tickets, title: 'Tickets · Koowner' },
  // Product
  { path: 'industries', component: Industries, title: 'Industries & flags · Koowner' },
  // Admin
  { path: 'audit', component: Audit, title: 'Audit log · Koowner' },
  { path: 'staff', component: Staff, title: 'Staff & roles · Koowner' },
  { path: 'account', component: Account, title: 'My account · Koowner' },
];
