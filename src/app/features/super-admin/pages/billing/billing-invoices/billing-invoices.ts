import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../../core/models/api.model';
import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { formatDate } from '../../../../../shared/utils/date-format';
import { saveFile } from '../../../../../shared/utils/download';
import { formatMoney, toAmount } from '../../../../../shared/utils/money';
import { Invoice } from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';

const PAGE_SIZE = 25;

/** Issued invoices, one invoice's detail and its PDF. */
@Component({
  selector: 'app-billing-invoices',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './billing-invoices.html',
  styleUrl: '../billing.css',
})
export class BillingInvoices {
  private readonly api = inject(BillingService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly notify = output<{ message: string; error?: boolean }>();

  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly toAmount = toAmount;

  readonly rows = signal<Invoice[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly search = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly page = signal(1);

  readonly openId = signal<string | null>(this.route.snapshot.queryParamMap.get('invoice'));
  readonly invoice = signal<Invoice | null>(null);
  readonly invoiceError = signal('');
  readonly downloading = signal<string | null>(null);
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    this.load();
    const id = this.openId();
    if (id) this.loadInvoice(id);
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api
      .invoices({
        search: this.search().trim() || undefined,
        from: this.from() ? new Date(`${this.from()}T00:00:00`).toISOString() : undefined,
        to: this.to() ? new Date(`${this.to()}T23:59:59.999`).toISOString() : undefined,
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
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load invoices.'));
          this.loading.set(false);
        },
      });
  }

  set(kind: 'search' | 'from' | 'to', value: string): void {
    this.page.set(1);
    if (kind === 'search') {
      this.search.set(value);
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.load(), 300);
      return;
    }
    (kind === 'from' ? this.from : this.to).set(value);
    this.load();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  open(id: string): void {
    this.openId.set(id);
    this.syncUrl(id);
    this.loadInvoice(id);
  }

  loadInvoice(id: string): void {
    this.invoice.set(null);
    this.invoiceError.set('');
    this.api.invoice(id).subscribe({
      next: (inv) => this.invoice.set(inv),
      error: (err) => this.invoiceError.set(apiErrorMessage(err, 'Couldn’t load this invoice.')),
    });
  }

  close(): void {
    this.openId.set(null);
    this.invoice.set(null);
    this.syncUrl(null);
  }

  private syncUrl(invoice: string | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { invoice },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  pdf(inv: Invoice, open = false): void {
    if (this.downloading()) return;
    this.downloading.set(inv.id);
    this.api.invoicePdf(inv.id).subscribe({
      next: (blob) => {
        this.downloading.set(null);
        if (open) {
          const url = URL.createObjectURL(blob);
          window.open(url, '_blank', 'noopener');
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } else {
          saveFile(blob, `${inv.invoiceNumber || 'invoice'}.pdf`);
        }
      },
      error: (err) => {
        this.downloading.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t get the invoice PDF.'),
          error: true,
        });
      },
    });
  }

  taxLabel(inv: Invoice): string {
    return inv.taxType === 'IGST' ? 'IGST' : inv.taxType === 'CGST_SGST' ? 'CGST + SGST' : 'Tax';
  }
}
