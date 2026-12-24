import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import { list } from '../../../shared/utils/read';
import {
  AutopayMandate,
  BillingPayment,
  BillingSettings,
  BillingSettingsInput,
  BillingSummary,
  BranchAutopay,
  DueRow,
  DueState,
  Invoice,
  MandateStatus,
  PaymentDetail,
  PaymentLink,
  PaymentQuery,
  RefundInput,
  Reminder,
  RemindResult,
} from '../models/billing.model';
import {
  readBillingSummary,
  readBranchAutopay,
  readDue,
  readInvoice,
  readMandate,
  readPayment,
  readPaymentDetail,
  readPaymentLink,
  readReminder,
  readRemindResult,
  readSettings,
} from '../utils/billing-read';

/** Filters shared by the payments list and its CSV export. */
type PaymentFilters = Omit<PaymentQuery, 'page' | 'limit'>;

/**
 * Billing and collections (`/super-admin/billing/*`), payment verification
 * (`/super-admin/payments/*`) and Razorpay links and autopay.
 */
@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/billing';

  private page<T>(path: string, query: object, read: (raw: unknown) => T): Observable<Page<T>> {
    return this.api
      .getPage<unknown>(path, { ...(query as Record<string, string | number | undefined>) })
      .pipe(map((page) => ({ ...page, data: page.data.map(read) })));
  }

  // ---------- Collections ----------

  summary(): Observable<BillingSummary> {
    return this.api.get<unknown>(`${this.base}/summary`).pipe(map(readBillingSummary));
  }

  dues(query: {
    state: DueState;
    days?: number;
    search?: string;
    adminId?: string;
    page?: number;
    limit?: number;
  }): Observable<Page<DueRow>> {
    return this.page(`${this.base}/dues`, query, readDue);
  }

  /** Send a reminder now; `channel` defaults to both on the API. */
  remind(branchId: string, channel?: 'EMAIL' | 'WHATSAPP' | 'BOTH'): Observable<RemindResult> {
    return this.api
      .post<unknown>(
        `${this.base}/branches/${encodeURIComponent(branchId)}/remind`,
        channel ? { channel } : {},
      )
      .pipe(map(readRemindResult));
  }

  reminders(query: {
    page?: number;
    limit?: number;
    adminId?: string;
    branchId?: string;
    kind?: DueState | '';
    trigger?: 'AUTO' | 'MANUAL' | '';
    status?: 'SENT' | 'FAILED' | '';
  }): Observable<Page<Reminder>> {
    return this.page(`${this.base}/reminders`, query, readReminder);
  }

  // ---------- Settings ----------

  settings(): Observable<BillingSettings> {
    return this.api.get<unknown>(`${this.base}/settings`).pipe(map(readSettings));
  }

  /** Send only the fields that changed. */
  updateSettings(body: BillingSettingsInput): Observable<BillingSettings> {
    return this.api.put<unknown>(`${this.base}/settings`, body).pipe(map(readSettings));
  }

  // ---------- Payments ----------

  payments(query: PaymentQuery = {}): Observable<Page<BillingPayment>> {
    return this.page(`${this.base}/payments`, query, readPayment);
  }

  exportPayments(filters: PaymentFilters = {}): Observable<Blob> {
    return this.api.download(`${this.base}/payments/export`, { ...filters });
  }

  payment(paymentId: string): Observable<PaymentDetail> {
    return this.api.get<unknown>(this.paymentPath(paymentId)).pipe(map(readPaymentDetail));
  }

  /** Records money returned by hand. Leave `amount` out to refund the rest. */
  refund(paymentId: string, body: RefundInput): Observable<unknown> {
    return this.api.post(`${this.paymentPath(paymentId)}/refund`, body);
  }

  /** Invoice an older paid payment (409 if it already has one). */
  issueInvoice(paymentId: string): Observable<Invoice> {
    return this.api.post<unknown>(`${this.paymentPath(paymentId)}/invoice`).pipe(map(readInvoice));
  }

  /** A Razorpay link for a pending payment; asking again returns the same link. */
  paymentLink(paymentId: string, notify = true): Observable<PaymentLink> {
    return this.api
      .post<unknown>(`${this.paymentPath(paymentId)}/payment-link`, { notify })
      .pipe(map(readPaymentLink));
  }

  /** `GET /super-admin/payments/pending`: payments waiting for staff to verify them. */
  pending(): Observable<BillingPayment[]> {
    return this.api
      .get<unknown>('/super-admin/payments/pending')
      .pipe(map((raw) => list(raw, 'payments', 'items', 'data').map(readPayment)));
  }

  /** Marks the payment paid and starts its subscription. */
  verify(paymentId: string, verificationNotes?: string): Observable<unknown> {
    return this.api.patch(
      `/super-admin/payments/${encodeURIComponent(paymentId)}/verify`,
      verificationNotes ? { verificationNotes } : {},
    );
  }

  reject(paymentId: string, verificationNotes: string): Observable<unknown> {
    return this.api.patch(`/super-admin/payments/${encodeURIComponent(paymentId)}/reject`, {
      verificationNotes,
    });
  }

  // ---------- Invoices ----------

  invoices(query: {
    page?: number;
    limit?: number;
    adminId?: string;
    branchId?: string;
    search?: string;
    from?: string;
    to?: string;
  }): Observable<Page<Invoice>> {
    return this.page(`${this.base}/invoices`, query, readInvoice);
  }

  invoice(invoiceId: string): Observable<Invoice> {
    return this.api.get<unknown>(this.invoicePath(invoiceId)).pipe(map(readInvoice));
  }

  invoicePdf(invoiceId: string): Observable<Blob> {
    return this.api.download(`${this.invoicePath(invoiceId)}/pdf`);
  }

  // ---------- Autopay (Razorpay) ----------

  autopayList(query: {
    page?: number;
    limit?: number;
    status?: MandateStatus | '';
    branchId?: string;
    adminId?: string;
  }): Observable<Page<AutopayMandate>> {
    return this.page(`${this.base}/autopay`, query, readMandate);
  }

  branchAutopay(branchId: string): Observable<BranchAutopay> {
    return this.api.get<unknown>(this.autopayPath(branchId)).pipe(map(readBranchAutopay));
  }

  /** `planCode` and `billingCycle` are needed only for a branch on a trial or with no paid plan. */
  setupAutopay(
    branchId: string,
    body: { planCode?: string; billingCycle?: 'MONTHLY' | 'YEARLY' } = {},
  ): Observable<AutopayMandate> {
    return this.api.post<unknown>(this.autopayPath(branchId), body).pipe(map(readMandate));
  }

  cancelAutopay(branchId: string, reason: string): Observable<AutopayMandate> {
    return this.api
      .post<unknown>(`${this.autopayPath(branchId)}/cancel`, { reason })
      .pipe(map(readMandate));
  }

  private paymentPath(paymentId: string): string {
    return `${this.base}/payments/${encodeURIComponent(paymentId)}`;
  }

  private invoicePath(invoiceId: string): string {
    return `${this.base}/invoices/${encodeURIComponent(invoiceId)}`;
  }

  private autopayPath(branchId: string): string {
    return `${this.base}/branches/${encodeURIComponent(branchId)}/autopay`;
  }
}
