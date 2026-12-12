
import {
  HttpInterceptorFn,
  HttpErrorResponse
} from '@angular/common/http';

import {
  inject
} from '@angular/core';

import {
  catchError,
  switchMap,
  throwError
} from 'rxjs';

import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';

export const authInterceptor: HttpInterceptorFn = (
  req,
  next
) => {

  const authService = inject(AuthService);

  const isAuthEndpoint =
    req.url.includes('/auth/super-admin/login') ||
    req.url.includes('/auth/refresh') || 
    req.url.includes('/forgot-password') ||
    req.url.includes('/reset-password');

  const request = req.clone({
    withCredentials: true,

    setHeaders: authService.token && !isAuthEndpoint
      ? {
          Authorization: `Bearer ${authService.token}`
        }
      : {}
  });

  return next(request).pipe(

    catchError((error: HttpErrorResponse) => {

      if (
        error.status === 401 &&
        !isAuthEndpoint &&
        authService.token
      ) {

        return authService.refreshAccessToken().pipe(

          switchMap(response => {

            const retryRequest = req.clone({
              withCredentials: true,

              setHeaders: {
                Authorization:
                  `${response.data.tokenType || 'Bearer'} ${response.data.accessToken}`
              }
            });

            return next(retryRequest);
          }),

          catchError(refreshError => {

            authService.clearSession();

            if (environment.enableLogging) {
              console.error(
                'Session expired. Please login again.'
              );
            }

            return throwError(() => refreshError);
          })
        );
      }

      return throwError(() => error);
    })
  );
};
