
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {

  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated || !authService.currentUser) {
    return router.createUrlTree(['/auth/login']);
  }

  if (authService.mustChangePassword) {
    return router.createUrlTree(['/auth/change-password']);
  }

  return true;
};
