/**
 * Sample data for the platform pages that have no API yet (messaging & health), plus the
 * old audit sample still written by pages not yet on the API.
 */

// =====================================================================
// Audit log: no longer shown. The Audit page reads the real API; pages still on mock
// data keep calling logAudit() until they are wired to the API (the backend audits for them).
// =====================================================================

export type AuditType =
  | 'Plan change'
  | 'Plan edit'
  | 'Refund'
  | 'Invoice paid'
  | 'Payment reminder'
  | 'Restrict'
  | 'Provision'
  | 'View as tenant'
  | 'Delivery alert'
  | 'Export'
  | 'Flag change'
  | 'Industry pack'
  | 'Role change'
  | 'Permission change'
  | 'Invite'
  | 'Deactivate'
  | 'Reactivate'
  | 'Two-factor reminder'
  | 'Sign-in'
  | 'Failed sign-in';

/** Tag colour per action type: neutral for reads, warm for money and access, red for blocks. */
export const AUDIT_TONES: Record<AuditType, 'info' | 'warning' | 'danger' | 'neutral' | 'success'> = {
  'Plan change': 'info',
  'Plan edit': 'info',
  'Flag change': 'info',
  'Industry pack': 'info',
  'Permission change': 'info',
  Refund: 'warning',
  'Payment reminder': 'warning',
  'Role change': 'warning',
  Invite: 'warning',
  'Two-factor reminder': 'warning',
  Restrict: 'danger',
  Deactivate: 'danger',
  'Failed sign-in': 'danger',
  'View as tenant': 'neutral',
  Export: 'neutral',
  'Delivery alert': 'neutral',
  'Sign-in': 'neutral',
  'Invoice paid': 'success',
  Provision: 'success',
  Reactivate: 'success',
};

export interface AuditEvent {
  id: number;
  /** Display time, e.g. "18 Dec 14:32". */
  time: string;
  /** For the date-range filter. */
  daysAgo: number;
  actor: string;
  role: string;
  type: AuditType;
  target: string;
  /** True when the target is a tenant, for the Tenant filter. */
  tenant: boolean;
  change: string;
  ip: string;
}

type AuditRow = [string, number, string, string, AuditType, string, string, string, boolean?];

const AUDIT_ROWS: AuditRow[] = [
  ['18 Dec 14:32', 0, 'Priya Nair', 'Support', 'Plan change', 'Glow Studio Salon', 'Basic to Starter', '103.48.6.12', true],
  ['18 Dec 14:05', 0, 'Neha Reddy', 'Finance', 'Refund', 'Care Dental', '₹4,000 credited', '103.48.6.40', true],
  ['18 Dec 12:48', 0, 'Aarav Mehta', 'Super admin', 'Flag change', 'Multi-branch', 'Premium tenants 10% to 20%', '103.48.6.7'],
  ['18 Dec 11:20', 0, 'Priya Nair', 'Support', 'View as tenant', 'Urban Cuts', 'Reason: ticket #309', '103.48.6.12', true],
  ['18 Dec 10:02', 0, 'Divya K.', 'Onboarding', 'Provision', 'Fit Studio', 'Starter plan, fitstudio.koowner.com', '103.48.6.31', true],
  ['18 Dec 09:15', 0, 'Aarav Mehta', 'Super admin', 'Sign-in', 'Super admin portal', 'Two-factor verified', '103.48.6.7'],
  ['17 Dec 18:02', 1, 'Aarav Mehta', 'Super admin', 'Restrict', 'Brow Bar', 'Overdue 14 days', '103.48.6.7', true],
  ['17 Dec 16:40', 1, 'Kavya Iyer', 'Read-only', 'Export', 'Tenants list', '38 rows, CSV', '103.48.6.55'],
  ['17 Dec 15:22', 1, 'Neha Reddy', 'Finance', 'Invoice paid', 'Pulse Studio', '₹30,000 received by UPI', '103.48.6.40', true],
  ['17 Dec 12:10', 1, 'Rohit S.', 'Onboarding', 'Payment reminder', 'Lash Lab', '₹30,000 overdue 8 days', '103.48.6.33', true],
  ['17 Dec 09:30', 1, 'Unknown', 'not signed in', 'Failed sign-in', 'support@koowner.com', '3 attempts, blocked for 15 min', '185.220.101.7'],
  ['16 Dec 17:52', 2, 'Aarav Mehta', 'Super admin', 'Role change', 'Kavya Iyer', 'Support to Read-only', '103.48.6.7'],
  ['16 Dec 14:18', 2, 'Aarav Mehta', 'Super admin', 'Flag change', 'GST invoices', 'On for all plans', '103.48.6.7'],
  ['16 Dec 10:05', 2, 'Priya Nair', 'Support', 'View as tenant', 'Nail Nest', 'Reason: ticket #302', '103.48.6.12', true],
  ['15 Dec 19:44', 3, 'Neha Reddy', 'Finance', 'Plan change', 'Care Dental', 'Monthly to yearly billing', '103.48.6.40', true],
  ['15 Dec 16:30', 3, 'Aarav Mehta', 'Super admin', 'Invite', 'kiran@koowner.com', 'Invited as Support', '103.48.6.7'],
  ['15 Dec 11:12', 3, 'Imran A.', 'Onboarding', 'Provision', 'Spa Haven', 'Basic plan, spahaven.koowner.com', '103.48.6.36', true],
  ['13 Dec 15:55', 5, 'Aarav Mehta', 'Super admin', 'Plan edit', 'Starter', 'Price ₹18,000 to ₹20,000', '103.48.6.7'],
  ['13 Dec 13:37', 5, 'Neha Reddy', 'Finance', 'Refund', 'Healing Hands', '₹3,000 credited', '103.48.6.40', true],
  ['10 Dec 18:02', 8, 'Aarav Mehta', 'Super admin', 'Industry pack', 'Fitness', 'Added Attendance module', '103.48.6.7'],
  ['10 Dec 10:15', 8, 'Aarav Mehta', 'Super admin', 'Permission change', 'Finance · Audit log', 'None to View', '103.48.6.7'],
  ['6 Dec 14:20', 12, 'Rohit S.', 'Onboarding', 'Restrict', 'Pulse Studio', 'Overdue 15 days', '103.48.6.33', true],
  ['28 Nov 11:00', 20, 'Neha Reddy', 'Finance', 'Refund', 'Glow Studio Salon', '₹10,000 credited', '103.48.6.40', true],
];

export const AUDIT: AuditEvent[] = AUDIT_ROWS.map(
  ([time, daysAgo, actor, role, type, target, change, ip, tenant = false], i) => ({
    id: AUDIT_ROWS.length - i,
    time,
    daysAgo,
    actor,
    role,
    type,
    target,
    tenant,
    change,
    ip,
  }),
);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Records an action taken in this session, newest first.
 * Pass `tenant: true` when the target is a tenant, so the Tenant filter finds it.
 */
export function logAudit(type: AuditType, target: string, change: string, tenant = false): void {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  AUDIT.unshift({
    id: (AUDIT[0]?.id ?? 0) + 1,
    time: `${now.getDate()} ${MONTHS[now.getMonth()]} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    daysAgo: 0,
    actor: 'You',
    role: 'Super admin',
    type,
    target,
    tenant,
    change,
    ip: 'This device',
  });
}

// =====================================================================
// Messaging & health
// =====================================================================

export type ServiceStatus = 'Operational' | 'Degraded' | 'Down';

export interface PlatformService {
  name: string;
  detail: string;
  status: ServiceStatus;
  uptime: number;
  latencyMs: number;
  note?: string;
}

export const SERVICES: PlatformService[] = [
  { name: 'Web app & API', detail: 'Tenant workspaces and mobile apps', status: 'Operational', uptime: 99.99, latencyMs: 182 },
  {
    name: 'WhatsApp gateway',
    detail: 'Meta Cloud API: receipts, reminders, campaigns',
    status: 'Degraded',
    uptime: 99.71,
    latencyMs: 940,
    note: 'Delivery delays to some Jio numbers since 14:10. Messages are queued and retried.',
  },
  { name: 'Payments', detail: 'Razorpay: subscriptions and UPI', status: 'Operational', uptime: 99.98, latencyMs: 310 },
  { name: 'SMS fallback', detail: 'OTPs when WhatsApp fails', status: 'Operational', uptime: 99.95, latencyMs: 420 },
  { name: 'Face-scan sync', detail: 'Attendance devices to cloud', status: 'Operational', uptime: 99.9, latencyMs: 260 },
  { name: 'Email', detail: 'Invoices and password resets', status: 'Operational', uptime: 100, latencyMs: 150 },
];

/** WhatsApp messages over the last 7 days. */
export const MESSAGE_DAYS = [
  { day: 'Fri', sent: 18420, failed: 310 },
  { day: 'Sat', sent: 24110, failed: 402 },
  { day: 'Sun', sent: 21980, failed: 365 },
  { day: 'Mon', sent: 16750, failed: 240 },
  { day: 'Tue', sent: 17320, failed: 255 },
  { day: 'Wed', sent: 19040, failed: 298 },
  { day: 'Thu', sent: 20660, failed: 1180 },
];

export const FAILURE_REASONS = [
  'Invalid or landline numbers',
  'Customer opted out',
  'Template paused by Meta',
  'Low quality rating',
];

export type TemplateStatus = 'Approved' | 'Pending' | 'Rejected';

export interface MessageTemplate {
  name: string;
  tenant: string;
  category: 'Utility' | 'Marketing';
  status: TemplateStatus;
  submitted: string;
  reason?: string;
}

export const TEMPLATES: MessageTemplate[] = [
  { name: 'appointment_reminder_v3', tenant: 'Care Dental', category: 'Utility', status: 'Pending', submitted: '2 h ago' },
  { name: 'diwali_offer_2026', tenant: 'Glow Studio Salon', category: 'Marketing', status: 'Rejected', submitted: 'Yesterday', reason: 'Promotional wording in a utility template' },
  { name: 'payslip_ready', tenant: 'Pulse Studio', category: 'Utility', status: 'Approved', submitted: 'Yesterday' },
  { name: 'membership_renewal', tenant: 'FitZone', category: 'Utility', status: 'Pending', submitted: 'Dec 16' },
  { name: 'new_arrivals_week', tenant: 'Daily Needs', category: 'Marketing', status: 'Approved', submitted: 'Dec 15' },
];
