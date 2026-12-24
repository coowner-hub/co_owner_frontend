
import { Routes } from '@angular/router';

import { AUTH_ROUTES } from './features/auth/auth.routes';

import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

import { DashboardPlaceholder } from './layouts/dashboards/dashboard-placeholder';
import { SuperAdminLayout } from './layouts/super-admin-layout/super-admin-layout';

export const routes: Routes = [

  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'auth/login'
  },

  {
    path: 'auth',
    children: AUTH_ROUTES
  },

  {
    path: 'super-admin',
    component: SuperAdminLayout,
    canActivate: [authGuard, roleGuard],
    data: {
      role: 'Super Admin',
      roles: ['SUPER_ADMIN']
    },
    loadChildren: () =>
      import('./features/super-admin/super-admin.routes').then((m) => m.SUPER_ADMIN_ROUTES)
  },

  {
    path: 'admin/dashboard',
    component: DashboardPlaceholder,
    canActivate: [authGuard, roleGuard],
    data: {
      role: 'Admin',
      roles: ['ADMIN']
    }
  },

  {
    path: 'manager/dashboard',
    component: DashboardPlaceholder,
    canActivate: [authGuard, roleGuard],
    data: {
      role: 'Manager',
      roles: ['MANAGER']
    }
  },

  {
    path: 'employee/dashboard',
    component: DashboardPlaceholder,
    canActivate: [authGuard, roleGuard],
    data: {
      role: 'Employee',
      roles: ['EMPLOYEE']
    }
  },

  {
    path: '**',
    redirectTo: 'auth/login'
  }

];
