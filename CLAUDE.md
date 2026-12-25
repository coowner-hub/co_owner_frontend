# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

KoOwner frontend: Angular 21 app (standalone components, no NgModules), with Vitest for unit tests via the Angular CLI. It talks to a backend REST API at `environment.apiUrl` (`https://api.koowner.com/api/v1` in both dev and prod for now).

## Commands

- `npm start`: dev server at http://localhost:4200 (uses the `development` configuration).
- `npm run build`: production build into `dist/`. `production` is the default build configuration.
- `npm run watch`: development build in watch mode.
- `npm test`: runs all unit tests (Vitest through `ng test`).
- Run a single spec file: `npx ng test --include src/app/features/auth/pages/login/login.spec.ts`
- On this Windows machine, run tests from PowerShell. From Git Bash every suite fails with "Vitest failed to find the runner" (the drive letter's case doesn't match what Vitest expects).
- Build budgets (`angular.json`, `production`): `anyComponentStyle` warns at 8 kB and errors at 12 kB, and the initial bundle warns at 500 kB. Move repeated rules into `src/styles/admin.css` before a component stylesheet nears 12 kB.
- Deployment: Render Web Service. Build with `npm install && npm run build`, start with `npx --yes serve -s dist/co_owmer_frontend/browser -l tcp://0.0.0.0:$PORT`. Never use `ng serve` (`npm start`) there: it rebuilds in memory, goes over the free tier's 512 MB, and doesn't bind `$PORT`.
- Formatting: Prettier (`npx prettier --write <file>`). Settings: `printWidth: 100`, single quotes, Angular parser for `.html`. No linter is configured.
- Scaffolding: `npx ng generate component <path>`. Components use the bare class name with no `Component` suffix (e.g. `Login`, `ChangePassword`), and each one has separate `.ts`/`.html`/`.css`/`.spec.ts` files.

## Environments

`src/environments/environment.ts` holds the **production** values. The development file currently points at the live API too (`https://api.koowner.com/api/v1`, which allows CORS from `http://localhost:4200`), so local testing changes real data. The `development` build configuration swaps in `environment.development.ts` using `fileReplacements` in `angular.json`. Always import `environment.ts`; never import the development file directly.

## Architecture

- `src/app/core/` holds app-wide singletons: services, guards, the HTTP interceptor, and API/auth models.
- `src/app/features/<feature>/` holds feature areas. Each one exports its own `*_ROUTES` array: `AUTH_ROUTES` is mounted eagerly as `children`, and `SUPER_ADMIN_ROUTES` is lazy-loaded with `loadChildren` under the `SuperAdminLayout` component, with the guards on the parent route. To add a super-admin page, add a route (with a `title` and `canActivate: [pageAccessGuard]`) to `super-admin.routes.ts`, its permission area to `PAGE_AREAS` in `super-admin-access.ts`, and a nav entry to the layout's sidebar sections. The sidebar hides pages the user can't VIEW, the guard sends them to the first page they can open, and `/super-admin` itself redirects there, so Support, Finance and Read-only staff never land on a page of 403s. Features so far: `auth` (login, change-password, forgot/reset-password, onboarding) and `super-admin` (dashboard, tenants, onboarding pipeline, plans & free trial, billing, messaging & health, tickets inbox, industries & flags, audit log, staff & roles, my account). Every super-admin page now reads the API. The old sample data in `features/super-admin/data/` (`super-admin.mock.ts`, `platform.mock.ts`) is no longer used by any page, apart from the `initials()` helper; don't build on it or call its `logAudit()`.
- `src/app/layouts/` holds layout shells. `/super-admin/*` renders inside `SuperAdminLayout` (navy sidebar with grouped nav sections, no top bar). The other role dashboards still use `DashboardPlaceholder`.
- `shared/utils/` holds pure helpers: `api-error`, `money`, `download`, `date-format` (`timeAgo` etc.), `read` (defensive readers for untyped responses, see below), and `password` (`STRONG_PASSWORD` is the API's password rule, plus `generatePassword()`). The other `shared/` folders (components, directives, pipes, validators, models) and `state/` are empty placeholders.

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
- **After a password change or reset** the session ends and the user is sent to `/auth/login?password=changed|reset`, where login shows a notice. They sign in again with the new password; they are not taken to the dashboard. The forgot, reset and change password pages reuse the login page's layout and `login.css` (`styleUrls: ['../login/login.css', './<page>.css']`, plus `<app-auth-showcase />`), and their own stylesheet holds only extras.
- **Roles and URLs**: the roles are `SUPER_ADMIN | ADMIN | MANAGER | EMPLOYEE` (`UserRole` in `auth.model.ts`). Each role has a dashboard at `/<role-kebab>/dashboard` (e.g. `/super-admin/dashboard`). Several guards build this URL with `role.toLowerCase().replace('_', '-')`, and `guestGuard` has an explicit map. Keep the role-to-URL mapping consistent across all of them if you add roles or routes.
- **Login endpoint**: login currently calls `/auth/super-admin/login`.
- **API responses**: the API wraps responses as `{ success, message, data, meta? }` (`ApiResponse<T>` in `core/models/api.model.ts`); errors are `{ success: false, message, errors: [{ field, message }] }`. The API reference is the Swagger page at https://api.koowner.com/api/docs/ (the OpenAPI spec is embedded in its `swagger-ui-init.js`).
- **Permissions**: platform staff also have a `platformRole` (`SUPER_ADMIN | FINANCE | SUPPORT | READ_ONLY`) and a `permissions` map (area → `NONE | VIEW | EDIT | FULL`) on `AuthUser`. Use `AuthService.can(area, level)` to hide actions the backend would refuse with 403. If a sign-in response has no `permissions`, `AuthService` loads them from `/auth/me`; if that also fails, `can()` gives the platform super admin full access and everyone else none.

### Calling the API

Go through `ApiService` (`core/services/api.service.ts`), not `HttpClient` directly. It takes paths relative to `environment.apiUrl`, unwraps `data`, gives list endpoints back as `Page<T>` (`{ data, meta }`), drops empty query params, and has `download()` for CSV/PDF blobs (save them with `shared/utils/download.ts`; the API doesn't expose `Content-Disposition`, so pick the filename yourself). Super-admin endpoints get one service per area in `features/super-admin/services/`, with their types in `features/super-admin/models/`. Shared admin styles used by API-backed pages (toolbar, search, empty/loading states, pager, `.filter-on`, the `.history` list, `.toast.error`, `.link-btn`, `.danger`, `.stack`, `.form-row`, `.seg` tabs, `.notice` lines) live in `src/styles/admin.css`. Show errors with `apiErrorMessage()` / `apiFieldErrors()` from `shared/utils/api-error.ts`. The backend writes the audit log itself, so pages wired to the API must not call the mock `logAudit()`.

API conventions and decisions that aren't obvious from a single file:

- **Untyped responses**: many responses (summaries, dashboard data, system status, ticket people and messages, onboarding tenants, tenant profile/branch/create/payments) are only "object" in the spec. Read them with `shared/utils/read.ts` (`at`/`num`/`str`/`list`/`ref`/`counts`, which try several field names) or the per-area readers (`utils/dashboard-read.ts`, `utils/billing-read.ts`, `branchValues()`, `createdId()`). Once real shapes are confirmed, narrow `dashboard-read.ts`. Rates may arrive as fractions or percentages, so work them out from counts where possible.
- **Money** arrives as decimal strings: use `toAmount()` / `formatMoney()` from `shared/utils/money.ts`.
- **Subscriptions belong to branches**, not tenants: plan changes, renewals, trial extensions and cancellations go through `TenantsService` per branch (renewals and conversions via the tenant page's `SubscriptionDialog`).
- **No bulk endpoints**: the Tenants bulk bar (`TenantBulk`) calls the per-tenant endpoint for each selected tenant, three at a time, and keeps failures selected. Bulk CSV export is one `/tenants/export?search=<owner email>` per tenant joined with `joinCsv()`.
- **Tenants City filter** is a dropdown filled from `GET /super-admin/tenants/cities` (`[{ city, state, tenantCount }]`, most tenants first, spellings already merged by the API). The chosen `city` is sent as is to `/tenants?city=` and to the CSV export. `loadCities()` runs on open and again on `reloadAll()`.
- **Delete tenant** is `DELETE /super-admin/tenants/{id}` with `{ confirmBusinessName, reason }` (reason ≥ 10 chars); `ApiService.delete()` takes an optional body for this.
- **Onboarding** stages (SIGNED_UP → LOGGED_IN → SET_UP → FIRST_BILL → ACTIVE, plus stuck) are computed by the backend, so there is no manual "advance". The page is a stage funnel (click a step to send the API's `stage` filter) above one list, with stuck tenants first under their own heading; the user chose this over the old kanban board. A nudge returns 409 within 24 h unless `force`.
- **View as tenant / Sessions**: the read-only panel reloads `GET /super-admin/tenants/{id}`; impersonation starts a 15-minute read-only token with the fixed `VIEW_AS_REASON`.
- **URL state**: tabbed pages (Billing, Messaging & health) keep the tab in `?tab=`; drawers open from `?payment=<id>`, `?invoice=<id>`, `?new=1` (create tenant; the old `?provision` URL redirects there). Pages link into the audit log pre-filtered with the API's own params (`?action=`, `?adminId=<tenantId>&tenant=<name>`, `?actorId=`, `?search=`). Audit entries shown elsewhere use `features/super-admin/utils/audit-format.ts`.
- **My account** shows only the profile and signed-in devices (`/auth/sessions` returns `data.sessions`). The user removed its change-password form on purpose; `/auth/change-password` is only used by the forced change-password screen.
- **Dashboard** endpoints all need `DASHBOARD` ≥ `VIEW`; only `summary` takes the `range` filter.
- **Endpoints deliberately not called**: `/tenants/{id}/export-data` (the user removed "Download all data"), `/super-admin/tenants/{id}/reset-password` (super admins don't set tenant passwords; owners use Forgot password), the legacy `/super-admin/admins/*` and `/business-types` (replaced by `/tenants` and `/industries`), the tenant-app `/support/tickets/*`, and `/webhooks/*` (server-to-server).

### Components

Standalone components use `inject()` instead of constructor injection, and reactive forms (`FormBuilder.nonNullable`). The app is **zoneless** (no zone.js), so UI state changed inside async callbacks (HTTP subscribe, timers) must be a `signal()`; a plain class field there won't re-render until an unrelated event. All auth pages (login, forgot/reset/change password) use signals, a request `timeout()`, and `apiErrorMessage()`. When a form calls the API, copy the API's length and pattern rules from the Swagger spec into its validators, so the problem is caught under the field before the API returns a 400. A `<select [value]="x()">` whose options come from an `@for` must also put `[selected]="option === x()"` on each option. Otherwise the value is set before the options exist, and the browser shows the first option instead of the real one.

### Tests

Specs for API-backed pages mock the backend with `provideHttpClient()` + `provideHttpClientTesting()` and `HttpTestingController`. Typed sample responses live beside the pages in `*-fixtures.ts` files (e.g. `pages/tenants/tenant-fixtures.ts`). Only specs import them, never app code.

### Styling

Global styles come from `src/styles/styles.css` and `src/styles/theme.css`, which are registered in `angular.json`. `styles.css` also `@import`s `admin.css` (shared admin console classes: `.card`, `.btn*`, `.badge-*`, `.table`, `.select`); add new global files by importing them there, since a running `ng serve` does not pick up `angular.json` changes. The root `src/styles.css` is unused. `theme.css` defines the design tokens as CSS custom properties (e.g. `--color-primary`, `--color-background`, `--color-text-primary`); use these tokens instead of hard-coded colors. The super-admin portal is navy (sidebar, text) with orange (`--color-highlight`) as its accent: main buttons (`.btn-primary` and `.btn-dark` are both the orange gradient, `--gradient-highlight` + `--shadow-highlight`), other `.btn`s turn orange on hover, links, `.link-btn`/`.card-link`, the active `.seg` tab and tab underline, the orange bar before every `.card-title`, KPI top edges and icon chips, table row hover, and focus/selection. Use the `--color-link`, `--color-focus`/`--color-focus-ring`, `--color-selected`/`--color-selected-border` and `--color-fill`/`--color-fill-soft` tokens (all orange-based, with dark-mode values) rather than hard-coded colours. Status badges (success/warning/danger) stay semantic. Font sizes come from the type-scale tokens in `theme.css` (`--fs-xs` 11 … `--fs-title` 22, `--fs-kpi` 22); don't add ad-hoc sizes. KPI cards use the shared `.kpi-grid` / `.kpi` / `.kpi-label` / `.kpi-value` / `.kpi-note` / `.kpi-featured` classes in `admin.css`, with `.kpi-top` + `.kpi-icon` (`.ok`/`.bad` variants) for an icon chip in the corner. Dark mode works by `ThemeService` setting `data-theme="light|dark"` on `<html>`, and the choice is saved in localStorage under `koowner-theme`.
