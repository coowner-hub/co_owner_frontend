import { HttpErrorResponse } from '@angular/common/http';

import { ApiErrorResponse } from '../../core/models/api.model';

/** A message for the user from a failed API call: field errors first, then the API message. */
export function apiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'Can’t reach the server. Check your connection and try again.';

  const body = error.error as Partial<ApiErrorResponse> | null;
  const fieldErrors = Array.isArray(body?.errors) ? body!.errors : [];
  if (fieldErrors.length) return fieldErrors.map((e) => e.message).join(' ');
  if (typeof body?.message === 'string' && body.message) return body.message;
  if (error.status === 403) return 'You don’t have permission to do that.';
  return fallback;
}

/** Field-level errors from a 400 response, keyed by field name. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof HttpErrorResponse)) return {};
  const body = error.error as Partial<ApiErrorResponse> | null;
  const result: Record<string, string> = {};
  for (const e of Array.isArray(body?.errors) ? body!.errors : []) {
    if (e.field && !result[e.field]) result[e.field] = e.message;
  }
  return result;
}
