import { at, bool, list, num, ref, str } from '../../../shared/utils/read';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  Ticket,
  TicketCategory,
  TicketMessage,
  TicketPriority,
  TicketStatus,
} from '../models/ticket.model';

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

const STAFF_SENDERS = ['STAFF', 'PLATFORM', 'PLATFORM_STAFF', 'AGENT', 'SUPPORT', 'SUPER_ADMIN'];

/** A ticket message; the spec types it only as "object". */
export function readMessage(raw: unknown): TicketMessage {
  const isInternal = bool(raw, 'isInternal', 'internal') ?? false;
  const sender = str(
    raw,
    'authorType',
    'senderType',
    'author.type',
    'sender.type',
    'from',
    'direction',
  ).toUpperCase();
  const fromStaff =
    isInternal ||
    STAFF_SENDERS.includes(sender) ||
    sender === 'OUTBOUND' ||
    !!at(raw, 'staff', 'staffId', 'authorStaff');
  return {
    id: str(raw, 'id'),
    body: str(raw, 'body', 'text', 'message', 'content'),
    isInternal,
    fromStaff,
    author:
      str(
        raw,
        'author.name',
        'sender.name',
        'staff.name',
        'user.name',
        'authorName',
        'senderName',
        'createdBy.name',
      ) || (fromStaff ? 'Koowner Support' : 'Tenant'),
    createdAt: str(raw, 'createdAt', 'sentAt'),
  };
}

export function readTicket(raw: unknown): Ticket {
  const number = num(raw, 'number');
  return {
    id: str(raw, 'id'),
    number,
    reference: str(raw, 'reference') || (number !== null ? `#${number}` : ''),
    subject: str(raw, 'subject') || '(no subject)',
    category: oneOf<TicketCategory>(str(raw, 'category'), TICKET_CATEGORIES, 'OTHER'),
    priority: oneOf<TicketPriority>(str(raw, 'priority'), TICKET_PRIORITIES, 'NORMAL'),
    status: oneOf<TicketStatus>(str(raw, 'status'), TICKET_STATUSES, 'OPEN'),
    source: str(raw, 'source'),
    tenant: ref(at(raw, 'admin', 'tenant')),
    branch: ref(at(raw, 'branch')),
    requester: ref(at(raw, 'requester')),
    assignee: ref(at(raw, 'assignee')),
    sla: {
      firstReplyDueAt: str(raw, 'sla.firstReplyDueAt') || null,
      breached: bool(raw, 'sla.breached') ?? false,
      nearBreach: bool(raw, 'sla.nearBreach') ?? false,
      firstReplyMinutes: num(raw, 'sla.firstReplyMinutes'),
    },
    firstRespondedAt: str(raw, 'firstRespondedAt') || null,
    solvedAt: str(raw, 'solvedAt') || null,
    lastMessageAt: str(raw, 'lastMessageAt') || null,
    createdAt: str(raw, 'createdAt') || null,
    messages: list(raw, 'messages').map(readMessage),
  };
}

/** "45m", "2h 10m", "3d 4h". */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  return hours ? `${days}d ${hours}h` : `${days}d`;
}

export type SlaState = 'ok' | 'risk' | 'breached' | 'met';

/** The first-reply SLA as short text and a state for colouring. */
export function slaLabel(ticket: Ticket, now = Date.now()): { text: string; state: SlaState } {
  if (ticket.firstRespondedAt || ticket.sla.firstReplyMinutes !== null) {
    const minutes = ticket.sla.firstReplyMinutes;
    return { text: minutes !== null ? `Replied in ${duration(minutes)}` : 'Replied', state: 'met' };
  }
  if (ticket.status === 'SOLVED' || ticket.status === 'CLOSED')
    return { text: 'Done', state: 'met' };
  const due = ticket.sla.firstReplyDueAt ? new Date(ticket.sla.firstReplyDueAt).getTime() : NaN;
  if (Number.isNaN(due)) {
    return ticket.sla.breached
      ? { text: 'Overdue', state: 'breached' }
      : { text: '—', state: 'ok' };
  }
  const left = (due - now) / 60_000;
  if (ticket.sla.breached || left <= 0) {
    return { text: `Overdue ${duration(-left)}`, state: 'breached' };
  }
  return { text: `${duration(left)} left`, state: ticket.sla.nearBreach ? 'risk' : 'ok' };
}
