
// import { inject } from '@angular/core';
// import { CanActivateFn, Router } from '@angular/router';

// import { AuthService } from '../services/auth.service';

// export const guestGuard: CanActivateFn = () => {

//   const authService = inject(AuthService);
//   const router = inject(Router);

//   if (!authService.isAuthenticated) {
//     return true;
//   }

//   if (authService.mustChangePassword) {
//     return router.createUrlTree([
//       '/auth/change-password'
//     ]);
//   }

//   const role = authService.currentUser?.role;

//   return router.createUrlTree([
//     `/${role?.toLowerCase().replace('_', '-')}/dashboard`
//   ]);
// };


import { CanActivateFn } from '@angular/router';

export const guestGuard: CanActivateFn = () => {
  return true;
};