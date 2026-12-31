
import {
  HttpContextToken,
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

/**
 * A read-only "view as tenant" token. A request carrying one is sent with that token instead
 * of the staff member's, without the staff refresh cookie, and is never refreshed or retried:
 * the token has no refresh and simply stops working after 15 minutes.
 */
export const VIEW_AS_TOKEN = new HttpContextToken<string | null>(() => null);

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

  const viewAsToken = req.context.get(VIEW_AS_TOKEN);
  if (viewAsToken) {
    // The token only allows GET; refuse anything else here rather than at the API.
    if (req.method !== 'GET') {
      return throwError(() => new HttpErrorResponse({
        url: req.url,
        status: 403,
        statusText: 'Forbidden',
        error: { success: false, message: 'A read-only session can only view data.' }
      }));
    }
    return next(req.clone({
      withCredentials: false,
      setHeaders: { Authorization: `Bearer ${viewAsToken}` }
    }));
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
