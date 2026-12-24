import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import { DUE_STATE_LABELS, DUE_STATES, DueState, Reminder } from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';

const PAGE_SIZE = 25;

/** Every payment reminder sent, automatic or by staff. */
@Component({
  selector: 'app-billing-reminders',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './billing-reminders.html',
  styleUrl: '../billing.css',
})
export class BillingReminders {
  private readonly api = inject(BillingService);

  readonly kinds = DUE_STATES;
  readonly kindLabels: Partial<Record<string, string>> = DUE_STATE_LABELS;
  readonly formatDateTime = formatDateTime;

  readonly rows = signal<Reminder[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly kind = signal<DueState | ''>('');
  readonly trigger = signal<'AUTO' | 'MANUAL' | ''>('');
  readonly status = signal<'SENT' | 'FAILED' | ''>('');
  readonly page = signal(1);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .reminders({
        kind: this.kind(),
        trigger: this.trigger(),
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
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load reminders.'));
          this.loading.set(false);
        },
      });
  }

  set(key: 'kind' | 'trigger' | 'status', value: string): void {
    if (key === 'kind') this.kind.set(value as DueState | '');
    else if (key === 'trigger') this.trigger.set(value as 'AUTO' | 'MANUAL' | '');
    else this.status.set(value as 'SENT' | 'FAILED' | '');
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }
}
