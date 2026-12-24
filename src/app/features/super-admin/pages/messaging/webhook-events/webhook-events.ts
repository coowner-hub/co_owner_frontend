import { Component, inject, output, signal } from '@angular/core';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import {
  WEBHOOK_SOURCES,
  WEBHOOK_STATUSES,
  WEBHOOK_STATUS_LABELS,
  WebhookEvent,
  WebhookSource,
  WebhookStatus,
} from '../../../models/system.model';
import { SystemService } from '../../../services/system.service';

const PAGE_SIZE = 25;

/** Razorpay and WhatsApp webhook events, with a retry for failed ones. */
@Component({
  selector: 'app-webhook-events',
  standalone: true,
  templateUrl: './webhook-events.html',
  styleUrl: '../messaging-templates/messaging-templates.css',
})
export class WebhookEvents {
  private readonly api = inject(SystemService);
  private readonly auth = inject(AuthService);

  readonly notify = output<{ message: string; error?: boolean }>();

  readonly sources = WEBHOOK_SOURCES;
  readonly statuses = WEBHOOK_STATUSES;
  readonly statusLabels = WEBHOOK_STATUS_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly canRetry = this.auth.can('MESSAGING', 'FULL');

  readonly rows = signal<WebhookEvent[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly source = signal<WebhookSource | ''>('');
  readonly status = signal<WebhookStatus | ''>('');
  readonly page = signal(1);
  readonly retrying = signal<string | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .webhookEvents({
        source: this.source(),
        status: this.status(),
        page: this.page(),
        limit: PAGE_SIZE,
      })
      .subscribe({
        next: ({ data, meta }) => {
          this.rows.set(data);
          this.meta.set(meta);
          this.loading.set(false);
        },
        error: (err) => {
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load webhook events.'));
          this.loading.set(false);
        },
      });
  }

  set(kind: 'source' | 'status', value: string): void {
    if (kind === 'source') this.source.set(value as WebhookSource | '');
    else this.status.set(value as WebhookStatus | '');
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  retry(event: WebhookEvent): void {
    this.retrying.set(event.id);
    this.api.retryWebhook(event.id).subscribe({
      next: (updated) => {
        this.retrying.set(null);
        this.rows.update((rows) =>
          rows.map((r) => (r.id === event.id ? { ...r, ...(updated ?? {}) } : r)),
        );
        this.notify.emit({
          message:
            updated?.status === 'FAILED'
              ? `${event.eventType ?? 'Event'} failed again`
              : `${event.eventType ?? 'Event'} processed`,
          error: updated?.status === 'FAILED',
        });
      },
      error: (err) => {
        this.retrying.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t retry the event.'),
          error: true,
        });
      },
    });
  }

  tone(status?: WebhookStatus): string {
    return { RECEIVED: 'info', PROCESSED: 'success', IGNORED: 'neutral', FAILED: 'danger' }[
      status ?? 'RECEIVED'
    ];
  }
}
