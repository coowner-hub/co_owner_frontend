export type HealthState = 'OK' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

/** One tile on the status board. */
export interface HealthCheck {
  key: string;
  label: string;
  /** "12 ms", "Configured", "2 failed" … */
  value: string;
  detail: string;
  state: HealthState;
}

/** `GET /super-admin/system/status`, normalised (the spec types it only as "object"). */
export interface SystemStatus {
  status: HealthState;
  issues: string[];
  checks: HealthCheck[];
  checkedAt: string;
}

export const WEBHOOK_SOURCES = ['RAZORPAY', 'WHATSAPP'] as const;
export type WebhookSource = (typeof WEBHOOK_SOURCES)[number];

export const WEBHOOK_STATUSES = ['RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED'] as const;
export type WebhookStatus = (typeof WEBHOOK_STATUSES)[number];

export const WEBHOOK_STATUS_LABELS: Record<WebhookStatus, string> = {
  RECEIVED: 'Received',
  PROCESSED: 'Processed',
  IGNORED: 'Ignored',
  FAILED: 'Failed',
};

export interface WebhookEvent {
  id: string;
  source?: WebhookSource;
  eventId?: string | null;
  eventType?: string;
  status?: WebhookStatus;
  error?: string | null;
  attempts?: number;
  processedAt?: string | null;
  createdAt?: string;
}

export interface WebhookQuery {
  page?: number;
  limit?: number;
  source?: WebhookSource | '';
  status?: WebhookStatus | '';
  eventType?: string;
}
