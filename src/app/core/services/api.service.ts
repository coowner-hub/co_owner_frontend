import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse, Page, QueryParams } from '../models/api.model';

/**
 * Thin wrapper over HttpClient for the Koowner API. Paths are relative to
 * `environment.apiUrl`, and the `{ success, message, data }` envelope is
 * unwrapped, so callers get `data` directly. The auth interceptor adds the
 * token and handles 401s.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** `context` carries per-request flags for the interceptor, such as a view-as token. */
  get<T>(path: string, params?: QueryParams, context?: HttpContext): Observable<T> {
    return this.http
      .get<ApiResponse<T>>(this.url(path), { params: toParams(params), context })
      .pipe(map((res) => res.data as T));
  }

  /** For list endpoints that return `meta` pagination next to `data`. */
  getPage<T>(path: string, params?: QueryParams, context?: HttpContext): Observable<Page<T>> {
    return this.http
      .get<ApiResponse<T[]>>(this.url(path), { params: toParams(params), context })
      .pipe(
        map((res) => ({
          data: res.data ?? [],
          meta: res.meta ?? {
            page: 1,
            limit: res.data?.length ?? 0,
            totalRecords: res.data?.length ?? 0,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        })),
      );
  }

  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<ApiResponse<T>>(this.url(path), body).pipe(map((res) => res.data as T));
  }

  put<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.put<ApiResponse<T>>(this.url(path), body).pipe(map((res) => res.data as T));
  }

  patch<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.patch<ApiResponse<T>>(this.url(path), body).pipe(map((res) => res.data as T));
  }

  /** Some deletes need a confirmation body (e.g. deleting a tenant). */
  delete<T>(path: string, body?: unknown): Observable<T> {
    return this.http
      .delete<ApiResponse<T>>(this.url(path), body === undefined ? {} : { body })
      .pipe(map((res) => res.data as T));
  }

  /** For CSV exports and PDFs: returns the raw file. */
  download(path: string, params?: QueryParams): Observable<Blob> {
    return this.http.get(this.url(path), { params: toParams(params), responseType: 'blob' });
  }

  private url(path: string): string {
    return `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }
}

function toParams(params?: QueryParams): HttpParams {
  let httpParams = new HttpParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== null && value !== undefined && value !== '') {
      httpParams = httpParams.set(key, String(value));
    }
  }
  return httpParams;
}
