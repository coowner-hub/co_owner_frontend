
import { inject } from '@angular/core';
import {
  CanActivateFn,
  Router
} from '@angular/router';

import { AuthService } from '../services/auth.service';

import { UserRole } from '../models/auth.model';

export const roleGuard: CanActivateFn = route => {

  const authService = inject(AuthService);
  const router = inject(Router);

const allowedRoles =
  (route.data['roles'] as UserRole[] | undefined) ?? [];

  const currentRole =
    authService.currentUser?.role;

  if (!authService.isAuthenticated || !currentRole) {
    return router.createUrlTree(['/auth/login']);
  }

  if (authService.mustChangePassword) {
    return router.createUrlTree([
      '/auth/change-password'
    ]);
  }

  if (!allowedRoles.includes(currentRole)) {
    return router.createUrlTree([
      `/${currentRole.toLowerCase().replace('_', '-')}/dashboard`
    ]);
  }

  return true;
};
