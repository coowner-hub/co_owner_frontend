import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDate, formatDateTime } from '../../../../../shared/utils/date-format';
import { saveFile } from '../../../../../shared/utils/download';
import { formatMoney } from '../../../../../shared/utils/money';
import {
  BillingPayment,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_LABELS,
  PaymentMethod,
  PaymentStatus,
} from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';
import { PaymentDetail, paymentTone } from '../payment-detail/payment-detail';

const PAGE_SIZE = 25;

/** All payments (filters, CSV export), or only those waiting for verification. */
@Component({
  selector: 'app-billing-payments',
  standalone: true,
  imports: [PaymentDetail],
  templateUrl: './billing-payments.html',
  styleUrl: '../billing.css',
})
export class BillingPayments implements OnInit {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** `all`: `GET /billing/payments`; `pending`: `GET /payments/pending`. */
  readonly mode = input<'all' | 'pending'>('all');
  readonly notify = output<{ message: string; error?: boolean }>();

  readonly statuses = PAYMENT_STATUSES;
  readonly statusLabels: Partial<Record<string, string>> = PAYMENT_STATUS_LABELS;
  readonly methods = PAYMENT_METHODS;
  readonly methodLabels: Partial<Record<string, string>> = PAYMENT_METHOD_LABELS;
  readonly formatMoney = formatMoney;
  readonly formatDateTime = formatDateTime;
  readonly formatDate = formatDate;
  readonly tone = paymentTone;
  readonly canEdit = this.auth.can('BILLING', 'EDIT');

  readonly rows = signal<BillingPayment[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly exporting = signal(false);

  readonly status = signal<PaymentStatus | ''>('');
  readonly method = signal<PaymentMethod | ''>('');
  readonly search = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly page = signal(1);

  /** The payment open in the drawer (also `?payment=` in the URL). */
  readonly openId = signal<string | null>(this.route.snapshot.queryParamMap.get('payment'));
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    if (this.mode() === 'pending') {
      this.api.pending().subscribe({
        next: (rows) => {
          this.rows.set(rows);
          this.meta.set(null);
          this.loading.set(false);
        },
        error: (err) => this.fail(err),
      });
      return;
    }
    this.api.payments({ ...this.filters(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta }) => {
        this.rows.set(data);
        this.meta.set(meta);
        this.loading.set(false);
      },
      error: (err) => this.fail(err),
    });
  }

  private fail(err: unknown): void {
    this.loadError.set(apiErrorMessage(err, 'Couldn’t load payments.'));
    this.loading.set(false);
  }

  private filters() {
    return {
      status: this.status(),
      method: this.method(),
      search: this.search().trim(),
      from: this.from() ? new Date(`${this.from()}T00:00:00`).toISOString() : undefined,
      to: this.to() ? new Date(`${this.to()}T23:59:59.999`).toISOString() : undefined,
    };
  }

  set(kind: 'status' | 'method' | 'search' | 'from' | 'to', value: string): void {
    this.page.set(1);
    if (kind === 'search') {
      this.search.set(value);
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.load(), 300);
      return;
    }
    if (kind === 'status') this.status.set(value as PaymentStatus | '');
    else if (kind === 'method') this.method.set(value as PaymentMethod | '');
    else if (kind === 'from') this.from.set(value);
    else this.to.set(value);
    this.load();
  }

  hasFilters(): boolean {
    return !!(this.status() || this.method() || this.search() || this.from() || this.to());
  }

  clearFilters(): void {
    this.status.set('');
    this.method.set('');
    this.search.set('');
    this.from.set('');
    this.to.set('');
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.api.exportPayments(this.filters()).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveFile(blob, `payments-${new Date().toISOString().slice(0, 10)}.csv`);
      },
      error: (err) => {
        this.exporting.set(false);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t export payments.'),
          error: true,
        });
      },
    });
  }

  open(id: string): void {
    this.openId.set(id);
    this.syncUrl(id);
  }

  close(): void {
    this.openId.set(null);
    this.syncUrl(null);
  }

  private syncUrl(payment: string | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { payment },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  methodLabel(method: string): string {
    return this.methodLabels[method] ?? method ?? '—';
  }
}
