export const TICKET_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_ON_CUSTOMER',
  'SOLVED',
  'CLOSED',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['URGENT', 'HIGH', 'NORMAL', 'LOW'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_CATEGORIES = [
  'BILLING',
  'TECHNICAL',
  'ACCOUNT',
  'FEATURE_REQUEST',
  'OTHER',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_TABS = ['all', 'mine', 'unassigned', 'near_sla', 'solved'] as const;
export type TicketTab = (typeof TICKET_TABS)[number];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING_ON_CUSTOMER: 'Waiting on tenant',
  SOLVED: 'Solved',
  CLOSED: 'Closed',
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  NORMAL: 'Normal',
  LOW: 'Low',
};

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  BILLING: 'Billing',
  TECHNICAL: 'Technical',
  ACCOUNT: 'Account',
  FEATURE_REQUEST: 'Feature request',
  OTHER: 'Other',
};

export const TICKET_TAB_LABELS: Record<TicketTab, string> = {
  all: 'All',
  mine: 'Mine',
  unassigned: 'Unassigned',
  near_sla: 'Near SLA',
  solved: 'Solved',
};

/** First-reply SLA by priority, from the API docs. */
export const SLA_HOURS: Record<TicketPriority, number> = {
  URGENT: 2,
  HIGH: 8,
  NORMAL: 24,
  LOW: 72,
};

export interface Ref {
  id: string;
  name: string;
}

export interface TicketMessage {
  id: string;
  body: string;
  /** Internal notes are never shown to the tenant. */
  isInternal: boolean;
  /** Written by platform staff (vs. the tenant). */
  fromStaff: boolean;
  author: string;
  createdAt: string;
}

export interface TicketSla {
  firstReplyDueAt: string | null;
  breached: boolean;
  nearBreach: boolean;
  firstReplyMinutes: number | null;
}

/** `/super-admin/tickets` rows and detail, normalised (admin/branch/requester/assignee are untyped). */
export interface Ticket {
  id: string;
  number: number | null;
  /** "#311" or the API's reference. */
  reference: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  source: 'TENANT_APP' | 'STAFF' | string;
  tenant: Ref | null;
  branch: Ref | null;
  requester: Ref | null;
  assignee: Ref | null;
  sla: TicketSla;
  firstRespondedAt: string | null;
  solvedAt: string | null;
  lastMessageAt: string | null;
  createdAt: string | null;
  /** Only on the detail. */
  messages: TicketMessage[];
}

export interface TicketSummary {
  open: number | null;
  unassigned: number | null;
  mine: number | null;
  nearSla: number | null;
  breached: number | null;
  /** Average first reply, in minutes. */
  firstReplyMinutes: number | null;
  solvedThisWeek: number | null;
}

export interface TicketAssignee {
  id: string;
  name: string;
  role: string;
  openCount: number | null;
}

export interface TicketQuery {
  page?: number;
  limit?: number;
  tab: TicketTab;
  status?: TicketStatus | '';
  priority?: TicketPriority | '';
  category?: TicketCategory | '';
  adminId?: string;
  assigneeId?: string;
  search?: string;
}

export interface CreateTicketRequest {
  adminId: string;
  branchId?: string | null;
  subject: string;
  body: string;
  category?: TicketCategory;
  priority?: TicketPriority;
  assigneeId?: string | null;
}

export interface UpdateTicketRequest {
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: TicketCategory;
  /** `null` unassigns. */
  assigneeId?: string | null;
}

export interface TicketReplyRequest {
  body: string;
  isInternal?: boolean;
  status?: TicketStatus;
}
