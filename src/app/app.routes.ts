
import { Routes } from '@angular/router';

import { AUTH_ROUTES } from './features/auth/auth.routes';

import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

import { DashboardPlaceholder } from './layouts/dashboards/dashboard-placeholder';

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
    path: 'super-admin/dashboard',
    component: DashboardPlaceholder,
    canActivate: [authGuard, roleGuard],
    data: {
      role: 'Super Admin',
      roles: ['SUPER_ADMIN']
    }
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
