import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import { formatMoney } from '../../../../../shared/utils/money';
import { ref } from '../../../../../shared/utils/read';
import {
  MESSAGE_PURPOSES,
  MESSAGE_PURPOSE_LABELS,
  MESSAGE_STATUSES,
  MESSAGE_STATUS_LABELS,
  MessageLog,
  MessagePurpose,
  MessageStatus,
} from '../../../models/messaging.model';
import { MessagingService } from '../../../services/messaging.service';

const PAGE_SIZE = 25;

/** Every WhatsApp message the platform sent, with delivery state and errors. */
@Component({
  selector: 'app-message-logs',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './message-logs.html',
  styleUrl: '../messaging-templates/messaging-templates.css',
})
export class MessageLogs {
  private readonly api = inject(MessagingService);

  readonly statuses = MESSAGE_STATUSES;
  readonly statusLabels = MESSAGE_STATUS_LABELS;
  readonly purposes = MESSAGE_PURPOSES;
  readonly purposeLabels = MESSAGE_PURPOSE_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly formatMoney = formatMoney;
  readonly ref = ref;

  readonly rows = signal<MessageLog[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly status = signal<MessageStatus | ''>('');
  readonly purpose = signal<MessagePurpose | ''>('');
  readonly search = signal('');
  readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .logs({
        status: this.status(),
        purpose: this.purpose(),
        search: this.search().trim(),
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
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load the message log.'));
          this.loading.set(false);
        },
      });
  }

  set(kind: 'status' | 'purpose' | 'search', value: string): void {
    this.page.set(1);
    if (kind === 'search') {
      this.search.set(value);
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.load(), 300);
      return;
    }
    if (kind === 'status') this.status.set(value as MessageStatus | '');
    else this.purpose.set(value as MessagePurpose | '');
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  tone(status?: MessageStatus): string {
    return {
      QUEUED: 'neutral',
      SENT: 'info',
      DELIVERED: 'success',
      READ: 'success',
      FAILED: 'danger',
    }[status ?? 'QUEUED'];
  }

  /** The most recent thing that happened to the message. */
  when(row: MessageLog): string | null {
    return row.failedAt ?? row.readAt ?? row.deliveredAt ?? row.sentAt ?? null;
  }

  purposeLabel(purpose?: string | null): string {
    return purpose ? (MESSAGE_PURPOSE_LABELS[purpose as MessagePurpose] ?? purpose) : '—';
  }
}
