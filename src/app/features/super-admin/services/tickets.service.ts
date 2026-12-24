import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import { counts, list, num, str } from '../../../shared/utils/read';
import {
  CreateTicketRequest,
  Ticket,
  TicketAssignee,
  TicketQuery,
  TicketReplyRequest,
  TicketSummary,
  TicketTab,
  UpdateTicketRequest,
} from '../models/ticket.model';
import { readTicket } from '../utils/ticket-read';

export type TicketPage = Page<Ticket> & { tabs: Partial<Record<TicketTab, number>> };

/** Support tickets (`/super-admin/tickets`). Viewing needs `TICKETS` ≥ `VIEW`, changes `EDIT`. */
@Injectable({ providedIn: 'root' })
export class TicketsService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/tickets';

  summary(): Observable<TicketSummary> {
    return this.api.get<unknown>(`${this.base}/summary`).pipe(
      map((s) => ({
        open: num(s, 'open', 'openCount', 'counts.open'),
        unassigned: num(s, 'unassigned', 'unassignedCount', 'counts.unassigned'),
        mine: num(s, 'mine', 'mineCount', 'counts.mine'),
        nearSla: num(s, 'nearSla', 'near_sla', 'nearBreach', 'counts.nearSla'),
        breached: num(s, 'breached', 'slaBreached', 'counts.breached'),
        firstReplyMinutes: num(
          s,
          'firstReplyMinutes',
          'avgFirstReplyMinutes',
          'averageFirstReplyMinutes',
          'firstReply.averageMinutes',
          'firstReply.avgMinutes',
          'firstReplyTime.averageMinutes',
          'firstReplyTime.minutes',
        ),
        solvedThisWeek: num(
          s,
          'solvedThisWeek',
          'solvedLast7Days',
          'solved7d',
          'solved.thisWeek',
          'solved',
        ),
      })),
    );
  }

  /** Staff who can take tickets, with how many they have open. */
  assignees(): Observable<TicketAssignee[]> {
    return this.api.get<unknown>(`${this.base}/assignees`).pipe(
      map((data) =>
        list(data, 'assignees', 'items', 'staff').map((a) => ({
          id: str(a, 'id', 'staffId', 'userId'),
          name: str(a, 'name', 'fullName', 'email') || 'Staff',
          role: str(a, 'platformRole', 'role', 'roleLabel'),
          openCount: num(a, 'openCount', 'openTickets', 'open', 'assignedOpen'),
        })),
      ),
    );
  }

  /** The queue for a tab; `tabs` holds each tab's count from `meta.tabs`. */
  list(query: TicketQuery): Observable<TicketPage> {
    return this.api.getPage<unknown>(this.base, { ...query }).pipe(
      map((page) => ({
        data: page.data.map(readTicket),
        meta: page.meta,
        tabs: counts(page.meta, 'tabs') as Partial<Record<TicketTab, number>>,
      })),
    );
  }

  /** With every message, internal notes included. */
  get(ticketId: string): Observable<Ticket> {
    return this.api.get<unknown>(this.path(ticketId)).pipe(map(readTicket));
  }

  create(body: CreateTicketRequest): Observable<Ticket> {
    return this.api.post<unknown>(this.base, body).pipe(map(readTicket));
  }

  update(ticketId: string, body: UpdateTicketRequest): Observable<Ticket> {
    return this.api.patch<unknown>(this.path(ticketId), body).pipe(map(readTicket));
  }

  /** A public reply e-mails the requester; `isInternal` notes stay with staff. */
  reply(ticketId: string, body: TicketReplyRequest): Observable<unknown> {
    return this.api.post<unknown>(`${this.path(ticketId)}/messages`, body);
  }

  private path(ticketId: string): string {
    return `${this.base}/${encodeURIComponent(ticketId)}`;
  }
}
