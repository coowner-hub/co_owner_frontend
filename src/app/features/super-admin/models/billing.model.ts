import { PaymentMethod, PaymentStatus } from './tenant.model';

export type { PaymentMethod, PaymentStatus } from './tenant.model';
export { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from './tenant.model';

export const PAYMENT_STATUSES: PaymentStatus[] = [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
];
export const PAYMENT_METHODS: PaymentMethod[] = [
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CHEQUE',
  'RAZORPAY',
  'STRIPE',
  'OTHER',
];

/** A tenant, branch, plan or staff member as the billing endpoints embed it. */
export interface Ref {
  id: string;
  name: string;
}

/** `GET /super-admin/billing/summary`: this month's collections (India time). */
export interface BillingSummary {
  currency: string;
  monthFrom: string | null;
  monthTo: string | null;
  collectedCount: number;
  collected: string;
  tax: string;
  refundedCount: number;
  refunded: string;
  net: string;
  mrr: string;
  arr: string;
  payingBranches: number;
  pendingCount: number;
  pendingAmount: string;
  dueIn7Days: number;
  trialsEndingIn7Days: number;
  pastDue: number;
  expiredLast30Days: number;
}

export type DueState = 'DUE_SOON' | 'TRIAL_ENDING' | 'PAST_DUE' | 'EXPIRED';
export const DUE_STATES: DueState[] = ['DUE_SOON', 'TRIAL_ENDING', 'PAST_DUE', 'EXPIRED'];
export const DUE_STATE_LABELS: Record<DueState, string> = {
  DUE_SOON: 'Renewal due',
  TRIAL_ENDING: 'Trial ending',
  PAST_DUE: 'Past due',
  EXPIRED: 'Expired',
};

/** A branch to collect from (`GET /super-admin/billing/dues`). */
export interface DueRow {
  state: DueState;
  branch: Ref | null;
  tenant: Ref | null;
  planName: string;
  billingCycle: string;
  endsAt: string | null;
  graceEndsAt: string | null;
  daysLeft: number | null;
  /** What renewing costs now, tax included. */
  renewal: {
    planName: string;
    billingCycle: string;
    price: string;
    tax: string;
    total: string;
  } | null;
  lastReminderAt: string | null;
}

/** A row of `GET /super-admin/billing/payments` (and `/payments/pending`). */
export interface BillingPayment {
  id: string;
  amount: string;
  taxableAmount: string | null;
  taxAmount: string;
  refundedAmount: string;
  netAmount: string;
  currency: string;
  method: string;
  status: PaymentStatus;
  referenceNo: string | null;
  invoiceNumber: string | null;
  invoiceId: string | null;
  paidAt: string | null;
  createdAt: string | null;
  planName: string;
  billingCycle: string;
  subscriptionStatus: string;
  /** The subscription period this payment covers (read from `subscription`; untyped in the spec). */
  startsAt: string | null;
  endsAt: string | null;
  branch: Ref | null;
  tenant: Ref | null;
}

export interface Refund {
  id: string;
  amount: string;
  method: string;
  reason: string;
  referenceNo: string | null;
  refundedAt: string | null;
  by: string;
}

/** `GET /super-admin/billing/payments/{id}`: the payment with its invoice and refunds. */
export interface PaymentDetail extends BillingPayment {
  verificationNotes: string;
  verifiedBy: string;
  verifiedAt: string | null;
  paymentLinkUrl: string | null;
  invoice: Invoice | null;
  refunds: Refund[];
}

export interface InvoiceParty {
  name: string;
  gstin: string;
  address: string;
  state: string;
  email: string;
}

export interface InvoiceLine {
  description: string;
  quantity: number | null;
  amount: string;
}

/** `GET /super-admin/billing/invoices/{id}` (list rows carry the same fields, maybe fewer). */
export interface Invoice {
  id: string;
  invoiceNumber: string;
  issuedAt: string | null;
  currency: string;
  seller: InvoiceParty | null;
  buyer: InvoiceParty | null;
  lines: InvoiceLine[];
  subtotal: string;
  credit: string;
  taxableAmount: string;
  taxType: 'CGST_SGST' | 'IGST' | null;
  taxRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  paymentId: string;
  branch: Ref | null;
  tenant: Ref | null;
}

export type ReminderTrigger = 'AUTO' | 'MANUAL';
export type ReminderChannel = 'EMAIL' | 'WHATSAPP';

/** A row of `GET /super-admin/billing/reminders`. */
export interface Reminder {
  id: string;
  kind: DueState;
  trigger: ReminderTrigger;
  channel: ReminderChannel;
  daysBefore: number | null;
  recipient: string;
  status: 'SENT' | 'FAILED';
  error: string | null;
  attempts: number;
  createdAt: string | null;
  branch: Ref | null;
  tenant: Ref | null;
  sentBy: string;
}

/** `POST /super-admin/billing/branches/{id}/remind`. */
export interface RemindResult {
  kind: DueState | null;
  reminders: Reminder[];
  skipped: { channel: string; reason: string }[];
}

/** `GET`/`PUT /super-admin/billing/settings`. */
export interface BillingSettings {
  graceDays: number;
  reminderDaysBefore: number[];
  remindersEnabled: boolean;
  taxEnabled: boolean;
  taxRate: string;
  sacCode: string | null;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  email: string | null;
  phone: string | null;
  invoicePrefix: string;
  invoiceFooter: string | null;
  nextInvoiceSequence?: number;
  updatedAt?: string;
}

export type BillingSettingsInput = Partial<
  Omit<BillingSettings, 'taxRate' | 'nextInvoiceSequence' | 'updatedAt'> & { taxRate: number }
>;

export type MandateStatus =
  | 'CREATED'
  | 'AUTHENTICATED'
  | 'ACTIVE'
  | 'PENDING'
  | 'HALTED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'EXPIRED';
export const MANDATE_STATUSES: MandateStatus[] = [
  'CREATED',
  'AUTHENTICATED',
  'ACTIVE',
  'PENDING',
  'HALTED',
  'CANCELLED',
  'COMPLETED',
  'EXPIRED',
];
export const MANDATE_STATUS_LABELS: Record<MandateStatus, string> = {
  CREATED: 'Waiting for tenant',
  AUTHENTICATED: 'Authorised',
  ACTIVE: 'Active',
  PENDING: 'Charge pending',
  HALTED: 'Halted',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Completed',
  EXPIRED: 'Expired',
};

/** A Razorpay autopay mandate. */
export interface AutopayMandate {
  id: string;
  branchId: string;
  status: MandateStatus;
  plan: { id?: string; code?: string; name?: string } | null;
  billingCycle: 'MONTHLY' | 'YEARLY' | null;
  baseAmount: string;
  amount: string;
  currency: string;
  authorizationUrl: string | null;
  firstChargeAt: string | null;
  chargedCount: number;
  lastChargedAt: string | null;
  failureReason: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string | null;
  branch: Ref | null;
  tenant: Ref | null;
}

/** `GET /super-admin/billing/branches/{id}/autopay`. */
export interface BranchAutopay {
  branch: Ref | null;
  razorpayConfigured: boolean;
  current: AutopayMandate | null;
  history: AutopayMandate[];
}

/** `POST /super-admin/billing/payments/{id}/payment-link`. */
export interface PaymentLink {
  paymentId: string;
  linkId: string;
  url: string;
  reused: boolean;
  notified: boolean;
}

export interface PaymentQuery {
  page?: number;
  limit?: number;
  status?: PaymentStatus | '';
  method?: PaymentMethod | '';
  adminId?: string;
  branchId?: string;
  search?: string;
  from?: string;
  to?: string;
}

export interface RefundInput {
  amount?: number;
  reason: string;
  method: PaymentMethod;
  referenceNo?: string | null;
  refundedAt?: string;
}
