
import {
  ApplicationConfig,
  provideAppInitializer,
  inject
} from '@angular/core';

import { provideRouter } from '@angular/router';

import {
  provideHttpClient,
  withInterceptors
} from '@angular/common/http';

import { routes } from './app.routes';

import { authInterceptor } from './core/interceptors/auth.interceptor';

import { AuthService } from './core/services/auth.service';

import {
  catchError,
  of,
  firstValueFrom
} from 'rxjs';

export const appConfig: ApplicationConfig = {

  providers: [

    provideRouter(routes),

    provideHttpClient(
      withInterceptors([
        authInterceptor
      ])
    ),

    provideAppInitializer(() => {

      const auth = inject(AuthService);

      return firstValueFrom(
        auth.restoreSession().pipe(
          catchError(() => of(false))
        )
      );

    })

  ]

};
