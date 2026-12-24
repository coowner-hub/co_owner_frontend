import { at, bool, isObject, list, num, ref, str } from '../../../shared/utils/read';
import {
  AutopayMandate,
  BillingPayment,
  BillingSettings,
  BillingSummary,
  BranchAutopay,
  DueRow,
  DueState,
  Invoice,
  InvoiceParty,
  MandateStatus,
  PaymentDetail,
  PaymentLink,
  PaymentStatus,
  Refund,
  Reminder,
  RemindResult,
} from '../models/billing.model';

/**
 * Readers for the billing endpoints. Several of their responses are only "object" in
 * the spec (payment detail, pending payments, invoice rows, embedded branch/tenant),
 * so each field is looked up under the names the API is likely to use.
 */

const money = (raw: unknown, ...paths: string[]): string => str(raw, ...paths) || '0';
const orNull = (value: string): string | null => value || null;

function tenantRef(raw: unknown): { id: string; name: string } | null {
  return ref(at(raw, 'tenant', 'admin', 'owner', 'subscription.branch.admin', 'branch.admin'));
}

function branchRef(raw: unknown): { id: string; name: string } | null {
  return ref(at(raw, 'branch', 'subscription.branch'));
}

/** The branch a payment is for: on the payment itself or on its subscription. */
export const paymentBranch = branchRef;

/**
 * The period a payment's subscription runs for. The spec types `subscription` only as
 * "object", so try the likely names (branch subscriptions use `startsAt` / `endsAt`).
 */
export function paymentPeriod(raw: unknown): { startsAt: string | null; endsAt: string | null } {
  return {
    startsAt: orNull(
      str(
        raw,
        'subscription.startsAt',
        'subscription.currentPeriodStart',
        'subscription.periodStart',
        'subscription.startDate',
        'periodStart',
        'startsAt',
      ),
    ),
    endsAt: orNull(
      str(
        raw,
        'subscription.endsAt',
        'subscription.currentPeriodEnd',
        'subscription.periodEnd',
        'subscription.endDate',
        'subscription.expiresAt',
        'periodEnd',
        'endsAt',
      ),
    ),
  };
}

export function readBillingSummary(raw: unknown): BillingSummary {
  return {
    currency: str(raw, 'currency') || 'INR',
    monthFrom: orNull(str(raw, 'month.from')),
    monthTo: orNull(str(raw, 'month.to')),
    collectedCount: num(raw, 'collected.count') ?? 0,
    collected: money(raw, 'collected.amount', 'collected'),
    tax: money(raw, 'collected.tax'),
    refundedCount: num(raw, 'refunded.count') ?? 0,
    refunded: money(raw, 'refunded.amount', 'refunded'),
    net: money(raw, 'net'),
    mrr: money(raw, 'mrr'),
    arr: money(raw, 'arr'),
    payingBranches: num(raw, 'payingBranches') ?? 0,
    pendingCount: num(raw, 'pendingVerification.count') ?? 0,
    pendingAmount: money(raw, 'pendingVerification.amount'),
    dueIn7Days: num(raw, 'dueIn7Days') ?? 0,
    trialsEndingIn7Days: num(raw, 'trialsEndingIn7Days') ?? 0,
    pastDue: num(raw, 'pastDue') ?? 0,
    expiredLast30Days: num(raw, 'expiredLast30Days') ?? 0,
  };
}

export function readDue(raw: unknown): DueRow {
  const renewal = at(raw, 'renewal');
  return {
    state: (str(raw, 'state') || 'DUE_SOON') as DueState,
    branch: branchRef(raw),
    tenant: tenantRef(raw),
    planName: str(raw, 'subscription.plan.name', 'subscription.planName', 'plan.name'),
    billingCycle: str(raw, 'subscription.billingCycle', 'billingCycle'),
    endsAt: orNull(str(raw, 'subscription.endsAt', 'endsAt')),
    graceEndsAt: orNull(str(raw, 'subscription.graceEndsAt', 'graceEndsAt')),
    daysLeft: num(raw, 'daysLeft'),
    renewal: isObject(renewal)
      ? {
          planName: str(renewal, 'plan.name', 'plan'),
          billingCycle: str(renewal, 'billingCycle'),
          price: money(renewal, 'price'),
          tax: money(renewal, 'tax'),
          total: money(renewal, 'total'),
        }
      : null,
    lastReminderAt: orNull(str(raw, 'lastReminder.createdAt', 'lastReminder.sentAt')),
  };
}

export function readPayment(raw: unknown): BillingPayment {
  return {
    id: str(raw, 'id', 'paymentId'),
    amount: money(raw, 'amount', 'total'),
    taxableAmount: orNull(str(raw, 'taxableAmount')),
    taxAmount: money(raw, 'taxAmount', 'tax'),
    refundedAmount: money(raw, 'refundedAmount'),
    netAmount: money(raw, 'netAmount', 'amount'),
    currency: str(raw, 'currency') || 'INR',
    method: str(raw, 'method', 'paymentMethod'),
    status: (str(raw, 'status') || 'PENDING') as PaymentStatus,
    referenceNo: orNull(str(raw, 'referenceNo', 'reference')),
    invoiceNumber: orNull(str(raw, 'invoiceNumber', 'invoice.invoiceNumber')),
    invoiceId: orNull(str(raw, 'invoiceId', 'invoice.id')),
    paidAt: orNull(str(raw, 'paidAt')),
    createdAt: orNull(str(raw, 'createdAt')),
    planName: str(raw, 'subscription.plan.name', 'plan.name'),
    billingCycle: str(raw, 'subscription.billingCycle', 'billingCycle'),
    subscriptionStatus: str(raw, 'subscription.status'),
    ...paymentPeriod(raw),
    branch: branchRef(raw),
    tenant: tenantRef(raw),
  };
}

function readRefund(raw: unknown): Refund {
  return {
    id: str(raw, 'id'),
    amount: money(raw, 'amount'),
    method: str(raw, 'method'),
    reason: str(raw, 'reason'),
    referenceNo: orNull(str(raw, 'referenceNo')),
    refundedAt: orNull(str(raw, 'refundedAt', 'createdAt')),
    by: str(raw, 'refundedBy.name', 'createdBy.name', 'staff.name', 'by.name'),
  };
}

export function readPaymentDetail(raw: unknown): PaymentDetail {
  const payment = isObject(at(raw, 'payment')) ? at(raw, 'payment') : raw;
  const invoice = at(raw, 'invoice', 'payment.invoice');
  return {
    ...readPayment(payment),
    verificationNotes: str(payment, 'verificationNotes', 'notes'),
    verifiedBy: str(payment, 'verifiedBy.name', 'verifier.name'),
    verifiedAt: orNull(str(payment, 'verifiedAt')),
    paymentLinkUrl: orNull(str(payment, 'paymentLink.url', 'paymentLinkUrl', 'gatewayLinkUrl')),
    invoice: isObject(invoice) ? readInvoice(invoice) : null,
    refunds: list(raw, 'refunds', 'payment.refunds').map(readRefund),
  };
}

function readParty(raw: unknown): InvoiceParty | null {
  if (!isObject(raw)) return null;
  const address = [
    str(raw, 'addressLine', 'address'),
    str(raw, 'city'),
    str(raw, 'state'),
    str(raw, 'pincode'),
  ]
    .filter(Boolean)
    .join(', ');
  return {
    name: str(raw, 'legalName', 'businessName', 'name'),
    gstin: str(raw, 'gstin'),
    address,
    state: str(raw, 'state'),
    email: str(raw, 'email'),
  };
}

export function readInvoice(raw: unknown): Invoice {
  const taxType = str(raw, 'taxType');
  return {
    id: str(raw, 'id', 'invoiceId'),
    invoiceNumber: str(raw, 'invoiceNumber', 'number'),
    issuedAt: orNull(str(raw, 'issuedAt', 'createdAt')),
    currency: str(raw, 'currency') || 'INR',
    seller: readParty(at(raw, 'seller')),
    buyer: readParty(at(raw, 'buyer')),
    lines: list(raw, 'lines', 'items').map((line) => ({
      description: str(line, 'description', 'name', 'label'),
      quantity: num(line, 'quantity', 'qty'),
      amount: money(line, 'amount', 'total', 'price'),
    })),
    subtotal: money(raw, 'subtotal'),
    credit: money(raw, 'credit'),
    taxableAmount: money(raw, 'taxableAmount'),
    taxType: taxType === 'CGST_SGST' || taxType === 'IGST' ? taxType : null,
    taxRate: str(raw, 'taxRate'),
    cgst: money(raw, 'cgst'),
    sgst: money(raw, 'sgst'),
    igst: money(raw, 'igst'),
    total: money(raw, 'total', 'amount'),
    paymentId: str(raw, 'payment.id', 'paymentId'),
    branch: branchRef(raw) ?? ref(at(raw, 'payment.branch')),
    tenant:
      tenantRef(raw) ??
      ref(at(raw, 'payment.tenant')) ??
      (str(raw, 'buyer.businessName', 'buyer.legalName', 'buyer.name')
        ? {
            id: str(raw, 'buyer.adminId', 'buyer.id'),
            name: str(raw, 'buyer.businessName', 'buyer.legalName', 'buyer.name'),
          }
        : null),
  };
}

export function readReminder(raw: unknown): Reminder {
  return {
    id: str(raw, 'id'),
    kind: (str(raw, 'kind') || 'DUE_SOON') as DueState,
    trigger: str(raw, 'trigger') === 'MANUAL' ? 'MANUAL' : 'AUTO',
    channel: str(raw, 'channel') === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL',
    daysBefore: num(raw, 'daysBefore'),
    recipient: str(raw, 'recipient', 'to'),
    status: str(raw, 'status') === 'FAILED' ? 'FAILED' : 'SENT',
    error: orNull(str(raw, 'error', 'errorMessage')),
    attempts: num(raw, 'attempts') ?? 1,
    createdAt: orNull(str(raw, 'createdAt', 'sentAt')),
    branch: branchRef(raw),
    tenant: tenantRef(raw),
    sentBy: str(raw, 'sentBy.name'),
  };
}

export function readRemindResult(raw: unknown): RemindResult {
  const kind = str(raw, 'kind');
  return {
    kind: kind ? (kind as DueState) : null,
    reminders: list(raw, 'reminders').map(readReminder),
    skipped: list(raw, 'skipped').map((s) => ({
      channel: str(s, 'channel'),
      reason: str(s, 'reason'),
    })),
  };
}

export function readSettings(raw: unknown): BillingSettings {
  const nullable = (key: string): string | null => orNull(str(raw, key));
  return {
    graceDays: num(raw, 'graceDays') ?? 0,
    reminderDaysBefore: list(raw, 'reminderDaysBefore')
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n)),
    remindersEnabled: bool(raw, 'remindersEnabled') ?? false,
    taxEnabled: bool(raw, 'taxEnabled') ?? false,
    taxRate: str(raw, 'taxRate') || '0',
    sacCode: nullable('sacCode'),
    legalName: nullable('legalName'),
    gstin: nullable('gstin'),
    pan: nullable('pan'),
    addressLine: nullable('addressLine'),
    city: nullable('city'),
    state: nullable('state'),
    pincode: nullable('pincode'),
    email: nullable('email'),
    phone: nullable('phone'),
    invoicePrefix: str(raw, 'invoicePrefix'),
    invoiceFooter: nullable('invoiceFooter'),
    nextInvoiceSequence: num(raw, 'nextInvoiceSequence') ?? undefined,
    updatedAt: str(raw, 'updatedAt') || undefined,
  };
}

export function readMandate(raw: unknown): AutopayMandate {
  const cycle = str(raw, 'billingCycle');
  const plan = at(raw, 'plan');
  return {
    id: str(raw, 'id'),
    branchId: str(raw, 'branchId', 'branch.id'),
    status: (str(raw, 'status') || 'CREATED') as MandateStatus,
    plan: isObject(plan)
      ? { id: str(plan, 'id'), code: str(plan, 'code'), name: str(plan, 'name') }
      : null,
    billingCycle: cycle === 'MONTHLY' || cycle === 'YEARLY' ? cycle : null,
    baseAmount: money(raw, 'baseAmount'),
    amount: money(raw, 'amount'),
    currency: str(raw, 'currency') || 'INR',
    authorizationUrl: orNull(str(raw, 'authorizationUrl', 'shortUrl')),
    firstChargeAt: orNull(str(raw, 'firstChargeAt')),
    chargedCount: num(raw, 'chargedCount') ?? 0,
    lastChargedAt: orNull(str(raw, 'lastChargedAt')),
    failureReason: orNull(str(raw, 'failureReason')),
    cancelledAt: orNull(str(raw, 'cancelledAt')),
    cancelReason: orNull(str(raw, 'cancelReason')),
    createdAt: orNull(str(raw, 'createdAt')),
    branch: branchRef(raw),
    tenant: tenantRef(raw),
  };
}

export function readBranchAutopay(raw: unknown): BranchAutopay {
  const current = at(raw, 'current');
  return {
    branch: ref(at(raw, 'branch')),
    razorpayConfigured: bool(raw, 'razorpayConfigured') ?? true,
    current: isObject(current) ? readMandate(current) : null,
    history: list(raw, 'history').map(readMandate),
  };
}

export function readPaymentLink(raw: unknown): PaymentLink {
  return {
    paymentId: str(raw, 'paymentId'),
    linkId: str(raw, 'linkId', 'id'),
    url: str(raw, 'url', 'shortUrl'),
    reused: bool(raw, 'reused') ?? false,
    notified: bool(raw, 'notified') ?? false,
  };
}
