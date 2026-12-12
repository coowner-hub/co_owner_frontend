
import { Routes } from '@angular/router';

import { Login } from './pages/login/login';
import { ChangePassword } from './pages/change-password/change-password';

import { guestGuard } from '../../core/guards/guest.guard';
import { authGuard } from '../../core/guards/auth.guard';

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

import { ForgotPassword } from './pages/forgot-password/forgot-password';

import { ResetPassword } from './pages/reset-password/reset-password';

const passwordChangeGuard: CanActivateFn = () => {

  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated) {
    return router.createUrlTree(['/auth/login']);
  }

  if (auth.mustChangePassword) {
    return true;
  }

  const role = auth.currentUser?.role;

  return router.createUrlTree([
    `/${role?.toLowerCase().replace('_', '-')}/dashboard`
  ]);
};

export const AUTH_ROUTES: Routes = [

  {
    path: 'login',
    component: Login,
    canActivate: [guestGuard]
  },

  {
    path: 'change-password',
    component: ChangePassword,
    canActivate: [passwordChangeGuard]
  },

  {
    path: 'forgot-password',
    component: ForgotPassword,
    canActivate: [guestGuard]
  },

  {
    path: 'reset-password',
    component: ResetPassword,
    canActivate: [guestGuard]
  },

];
