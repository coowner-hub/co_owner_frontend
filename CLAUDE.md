# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

KoOwner frontend: Angular 21 app (standalone components, no NgModules), with Vitest for unit tests via the Angular CLI. It talks to a backend REST API at `environment.apiUrl` (`http://localhost:8000/api/v1` in dev, `https://api.koowner.com/api/v1` in prod).

## Commands

- `npm start`: dev server at http://localhost:4200 (uses the `development` configuration).
- `npm run build`: production build into `dist/`. `production` is the default build configuration.
- `npm run watch`: development build in watch mode.
- `npm test`: runs all unit tests (Vitest through `ng test`).
- Run a single spec file: `npx ng test --include src/app/features/auth/pages/login/login.spec.ts`
- Formatting: Prettier (`npx prettier --write <file>`). Settings: `printWidth: 100`, single quotes, Angular parser for `.html`. No linter is configured.
- Scaffolding: `npx ng generate component <path>`. Components use the bare class name with no `Component` suffix (e.g. `Login`, `ChangePassword`), and each one has separate `.ts`/`.html`/`.css`/`.spec.ts` files.

## Environments

`src/environments/environment.ts` holds the **production** values. The `development` build configuration swaps in `environment.development.ts` using `fileReplacements` in `angular.json`. Always import `environment.ts`; never import the development file directly.

## Architecture

- `src/app/core/` holds app-wide singletons: services, guards, the HTTP interceptor, and API/auth models.
- `src/app/features/<feature>/` holds feature areas. Each one exports its own `*_ROUTES` array, which `app.routes.ts` mounts as `children`. The only feature so far is `auth` (login, change-password, forgot/reset-password, onboarding).
- `src/app/layouts/` holds layout shells. The role dashboards currently all use one `DashboardPlaceholder`.
- `shared/` (components, directives, pipes, validators, utils, models) and `state/` are empty placeholders.

### Auth flow (spread across several files)

- **Token storage** ([auth.service.ts](src/app/core/services/auth.service.ts)): the access token lives **only in memory**, never in localStorage. The refresh token is an HTTP-only cookie, so backend calls use `withCredentials: true`. The current user is a `BehaviorSubject<AuthUser>`.
- **Session restore** ([app.config.ts](src/app/app.config.ts)): `provideAppInitializer` calls `AuthService.restoreSession()`, which calls `/auth/refresh` before the first navigation. As a result, guards can read auth state synchronously. A failed refresh is swallowed, and the user ends up on login.
- **Interceptor** ([auth.interceptor.ts](src/app/core/interceptors/auth.interceptor.ts)): it only handles URLs that start with `environment.apiUrl`. It attaches the Bearer token except on auth endpoints (login, refresh, forgot/reset-password); if you add a new public auth endpoint, add it to that `isAuthEndpoint` list. On a 401 it refreshes once and retries. `refreshAccessToken()` uses `shareReplay` so that concurrent 401s share one refresh call. If the refresh returns 401 or 403, the session is cleared.
- **Guards** (`core/guards/`):
  - `authGuard` requires a logged-in user.
  - `roleGuard` checks the current role against `route.data.roles`.
  - `guestGuard` is for pages only logged-out users should see.
  - `passwordChangeGuard` is defined inline in `auth.routes.ts`.

  When `mustChangePassword` is set, every guard sends the user to `/auth/change-password`.
- **Roles and URLs**: the roles are `SUPER_ADMIN | ADMIN | MANAGER | EMPLOYEE` (`UserRole` in `auth.model.ts`). Each role has a dashboard at `/<role-kebab>/dashboard` (e.g. `/super-admin/dashboard`). Several guards build this URL with `role.toLowerCase().replace('_', '-')`, and `guestGuard` has an explicit map. Keep the role-to-URL mapping consistent across all of them if you add roles or routes.
- **Login endpoint**: login currently calls `/auth/super-admin/login`.
- **API responses**: the API wraps responses as `{ success, message, data }` (`ApiResponse<T>`).

### Components

Standalone components use `inject()` instead of constructor injection, and reactive forms (`FormBuilder.nonNullable`). The app is **zoneless** (no zone.js), so UI state changed inside async callbacks (HTTP subscribe, timers) must be a `signal()`; a plain class field there won't re-render until an unrelated event. `Login` uses signals; other auth pages still use plain fields.

### Styling

Global styles come from `src/styles/styles.css` and `src/styles/theme.css`, which are registered in `angular.json`. The root `src/styles.css` is unused. `theme.css` defines the design tokens as CSS custom properties (e.g. `--color-primary`, `--color-background`, `--color-text-primary`); use these tokens instead of hard-coded colors. Dark mode works by `ThemeService` setting `data-theme="light|dark"` on `<html>`, and the choice is saved in localStorage under `koowner-theme`.
