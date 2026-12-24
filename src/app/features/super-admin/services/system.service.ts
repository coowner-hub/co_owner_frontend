import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import { SystemStatus, WebhookEvent, WebhookQuery } from '../models/system.model';
import { readSystemStatus } from '../utils/messaging-read';
import { num, str } from '../../../shared/utils/read';

/** `GET /health` (public): whether the API answers, and how fast. */
export interface ApiHealth {
  ok: boolean;
  latencyMs: number;
  version: string;
  uptimeSeconds: number | null;
}

/** Platform health and webhook events (`/super-admin/system`), under the `MESSAGING` permission. */
@Injectable({ providedIn: 'root' })
export class SystemService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/system';

  /** Times the public health check; a failure reads as `ok: false`, never an error. */
  health(): Observable<ApiHealth> {
    const started = performance.now();
    const latency = () => Math.round(performance.now() - started);
    return this.api.get<unknown>('/health').pipe(
      map((raw) => ({
        ok: !/down|error|fail/i.test(str(raw, 'status')),
        latencyMs: latency(),
        version: str(raw, 'version', 'build', 'commit'),
        uptimeSeconds: num(raw, 'uptime', 'uptimeSeconds'),
      })),
      catchError(() => of({ ok: false, latencyMs: latency(), version: '', uptimeSeconds: null })),
    );
  }

  status(): Observable<SystemStatus> {
    return this.api.get<unknown>(`${this.base}/status`).pipe(map(readSystemStatus));
  }

  webhookEvents(query: WebhookQuery = {}): Observable<Page<WebhookEvent>> {
    return this.api.getPage<WebhookEvent>(`${this.base}/webhook-events`, { ...query });
  }

  /** Needs `MESSAGING` = `FULL`; 409 if the event is already processed. */
  retryWebhook(eventId: string): Observable<WebhookEvent> {
    return this.api.post<WebhookEvent>(
      `${this.base}/webhook-events/${encodeURIComponent(eventId)}/retry`,
    );
  }
}
