export const MESSAGE_PURPOSES = [
  'BILLING_DUE_SOON',
  'BILLING_TRIAL_ENDING',
  'BILLING_PAST_DUE',
  'BILLING_EXPIRED',
  'ONBOARDING_NUDGE',
  'TICKET_REPLY',
] as const;
export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number];

export const MESSAGE_PURPOSE_LABELS: Record<MessagePurpose, string> = {
  BILLING_DUE_SOON: 'Renewal due soon',
  BILLING_TRIAL_ENDING: 'Trial ending',
  BILLING_PAST_DUE: 'Payment past due',
  BILLING_EXPIRED: 'Subscription expired',
  ONBOARDING_NUDGE: 'Onboarding nudge',
  TICKET_REPLY: 'Ticket reply',
};

export const MESSAGE_STATUSES = ['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  QUEUED: 'Queued',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  READ: 'Read',
  FAILED: 'Failed',
};

export const TEMPLATE_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PAUSED',
  'DISABLED',
] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PAUSED: 'Paused',
  DISABLED: 'Disabled',
};

export const TEMPLATE_CATEGORIES = ['UTILITY', 'MARKETING', 'AUTHENTICATION'] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  UTILITY: 'Utility',
  MARKETING: 'Marketing',
  AUTHENTICATION: 'Authentication',
};

/** `GET /super-admin/messaging/summary`, normalised. Rates are percentages. */
export interface MessagingSummary {
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  deliveryRate: number | null;
  readRate: number | null;
  failureRate: number | null;
  cost: number | null;
  byDay: { date: string; sent: number; delivered: number; failed: number }[];
  byPurpose: { purpose: string; total: number; failed: number }[];
}

export type DeliveryQuality = 'HIGH' | 'MEDIUM' | 'LOW';

/** A row of `GET /super-admin/messaging/tenants` (worst first). */
export interface MessagingTenant {
  tenantId: string;
  name: string;
  total: number;
  delivered: number;
  failed: number;
  deliveryRate: number | null;
  failureRate: number | null;
  cost: number | null;
  quality: DeliveryQuality;
}

/** A row of `GET /super-admin/messaging/logs`. */
export interface MessageLog {
  id: string;
  templateName?: string;
  purpose?: string | null;
  recipient?: string;
  status?: MessageStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  /** Decimal string. */
  cost?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  failedAt?: string | null;
  admin?: Record<string, unknown> | null;
  branch?: Record<string, unknown> | null;
}

export interface MessageLogQuery {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  adminId?: string;
  status?: MessageStatus | '';
  purpose?: MessagePurpose | '';
  search?: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  language?: string;
  category?: TemplateCategory;
  status?: TemplateStatus;
  purpose?: MessagePurpose | null;
  headerText?: string | null;
  bodyText?: string;
  footerText?: string | null;
  exampleValues?: string[];
  providerTemplateId?: string | null;
  rejectionReason?: string | null;
  submittedAt?: string | null;
  lastSyncedAt?: string | null;
}

export interface TemplateInput {
  name: string;
  language?: string;
  category: TemplateCategory;
  purpose?: MessagePurpose | null;
  headerText?: string | null;
  bodyText: string;
  footerText?: string | null;
  exampleValues?: string[];
}

/** PATCH: `name` and `language` can't change. */
export type TemplateUpdate = Partial<Omit<TemplateInput, 'name' | 'language'>>;

/** `GET /super-admin/messaging/purposes`: a system message and the variables its template needs. */
export interface PurposeInfo {
  purpose: string;
  label: string;
  description: string;
  variables: string[];
}

/** `GET /super-admin/messaging/settings`, normalised. */
export interface MessagingSettings {
  whatsappEnabled: boolean;
  whatsappConfigured: boolean;
  templatesConfigured: boolean;
  defaultCountryCode: string;
  marketingRate: number | null;
  utilityRate: number | null;
  authenticationRate: number | null;
}

export interface MessagingSettingsUpdate {
  whatsappEnabled?: boolean;
  defaultCountryCode?: string;
  marketingRate?: number;
  utilityRate?: number;
  authenticationRate?: number;
}

export interface TestMessageRequest {
  templateId: string;
  to: string;
  variables?: string[];
}
