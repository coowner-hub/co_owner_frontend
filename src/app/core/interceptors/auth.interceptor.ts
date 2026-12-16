
import {
  HttpInterceptorFn,
  HttpErrorResponse
} from '@angular/common/http';

import { inject } from '@angular/core';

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

  // Only intercept our backend API requests
  const isApiRequest = req.url.startsWith(
    environment.apiUrl
  );

  if (!isApiRequest) {
    return next(req);
  }

  const isAuthEndpoint =
    req.url.includes('/auth/super-admin/login') ||
    req.url.includes('/auth/refresh') ||
    req.url.includes('/auth/forgot-password') ||
    req.url.includes('/auth/reset-password');

  // Attach credentials only to our backend requests
  const request = req.clone({
    withCredentials: true,

    setHeaders:
      authService.token && !isAuthEndpoint
        ? {
            Authorization: `Bearer ${authService.token}`
          }
        : {}
  });

  return next(request).pipe(

    catchError((error: HttpErrorResponse) => {

      if (
        error.status !== 401 ||
        isAuthEndpoint ||
        !authService.token
      ) {
        return throwError(() => error);
      }

      return authService.refreshAccessToken().pipe(

        // Handle refresh errors separately
        catchError(refreshError => {

          if (
            refreshError instanceof HttpErrorResponse &&
            [401, 403].includes(refreshError.status)
          ) {
            authService.clearSession();
          }

          return throwError(() => refreshError);
        }),

        // Retry original request after successful refresh
        switchMap(response => {

          const retryRequest = req.clone({
            withCredentials: true,

            setHeaders: {
              Authorization:
                `${response.data.tokenType || 'Bearer'} ${response.data.accessToken}`
            }
          });

          return next(retryRequest);
        })
      );
    })
  );
};
