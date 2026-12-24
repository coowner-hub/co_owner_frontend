import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../core/models/api.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  TICKET_TABS,
  TICKET_TAB_LABELS,
  Ticket,
  TicketAssignee,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummary,
  TicketTab,
  UpdateTicketRequest,
} from '../../models/ticket.model';
import { TenantRow } from '../../models/tenant.model';
import { TenantsService } from '../../services/tenants.service';
import { TicketsService } from '../../services/tickets.service';
import { duration, slaLabel } from '../../utils/ticket-read';

const PAGE_SIZE = 25;

/** Support inbox for tickets raised by tenants or logged by staff, on `/super-admin/tickets`. */
@Component({
  selector: 'app-super-admin-tickets',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './tickets.html',
  styleUrl: './tickets.css',
})
export class Tickets {
  private readonly api = inject(TicketsService);
  private readonly tenantsApi = inject(TenantsService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly route = inject(ActivatedRoute);

  readonly tabs = TICKET_TABS;
  readonly tabLabels = TICKET_TAB_LABELS;
  readonly statuses = TICKET_STATUSES;
  readonly statusLabels = TICKET_STATUS_LABELS;
  readonly priorities = TICKET_PRIORITIES;
  readonly priorityLabels = TICKET_PRIORITY_LABELS;
  readonly categories = TICKET_CATEGORIES;
  readonly categoryLabels = TICKET_CATEGORY_LABELS;
  readonly timeAgo = timeAgo;
  readonly formatDateTime = formatDateTime;
  readonly slaLabel = slaLabel;

  readonly canView = this.auth.can('TICKETS', 'VIEW');
  readonly canEdit = this.auth.can('TICKETS', 'EDIT');

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toastTimer);
      clearTimeout(this.searchTimer);
    });
    if (!this.canView) return;
    this.loadSummary();
    this.loadList();
    this.api.assignees().subscribe({
      next: (a) => this.assignees.set(a),
      // The assignee dropdown just stays short; the queue still works.
      error: () => undefined,
    });
    const linked = this.route.snapshot.queryParamMap.get('ticket');
    if (linked) this.open(linked);
    if (this.canEdit && this.route.snapshot.queryParamMap.has('new')) this.openCreate();
  }

  // ---------- Summary ----------

  readonly summary = signal<TicketSummary | null>(null);

  loadSummary(): void {
    this.api.summary().subscribe({
      next: (s) => this.summary.set(s),
      error: () => this.summary.set(null),
    });
  }

  readonly stats = computed(() => {
    const s = this.summary();
    const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(v));
    return [
      {
        label: 'Open tickets',
        value: n(s?.open),
        note: s?.nearSla ? `${s.nearSla} near SLA` : 'none near SLA',
        tone: s?.nearSla ? 'negative' : '',
      },
      {
        label: 'Unassigned',
        value: n(s?.unassigned),
        note: s?.mine != null ? `${s.mine} assigned to you` : '',
        tone: s?.unassigned ? 'negative' : '',
      },
      {
        label: 'SLA breached',
        value: n(s?.breached),
        note: 'no first reply in time',
        tone: s?.breached ? 'negative' : 'positive',
      },
      {
        label: 'First reply time',
        value: s?.firstReplyMinutes != null ? duration(s.firstReplyMinutes) : '—',
        note: s?.solvedThisWeek != null ? `${s.solvedThisWeek} solved this week` : 'average',
        tone: '',
      },
    ];
  });

  // ---------- Queue ----------

  readonly tab = signal<TicketTab>('all');
  readonly search = signal('');
  readonly priority = signal<TicketPriority | ''>('');
  readonly category = signal<TicketCategory | ''>('');
  readonly tickets = signal<Ticket[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly tabCounts = signal<Partial<Record<TicketTab, number>>>({});
  readonly listLoading = signal(true);
  readonly listError = signal('');
  readonly assignees = signal<TicketAssignee[]>([]);

  loadList(page = 1): void {
    this.listLoading.set(true);
    this.listError.set('');
    this.api
      .list({
        tab: this.tab(),
        priority: this.priority(),
        category: this.category(),
        search: this.search().trim(),
        page,
        limit: PAGE_SIZE,
      })
      .subscribe({
        next: ({ data, meta, tabs }) => {
          this.tickets.set(page === 1 ? data : [...this.tickets(), ...data]);
          this.meta.set(meta);
          this.tabCounts.set(tabs);
          this.listLoading.set(false);
        },
        error: (err) => {
          this.listError.set(apiErrorMessage(err, 'Couldn’t load tickets.'));
          this.listLoading.set(false);
        },
      });
  }

  setTab(tab: TicketTab): void {
    this.tab.set(tab);
    this.loadList();
  }

  setSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadList(), 300);
  }

  setFilter(kind: 'priority' | 'category', value: string): void {
    if (kind === 'priority') this.priority.set(value as TicketPriority | '');
    else this.category.set(value as TicketCategory | '');
    this.loadList();
  }

  // ---------- Selected ticket ----------

  readonly selectedId = signal<string | null>(null);
  readonly selected = signal<Ticket | null>(null);
  readonly detailError = signal('');
  readonly saving = signal(false);

  open(id: string): void {
    this.selectedId.set(id);
    this.detailError.set('');
    this.replyForm.reset();
    // Show the row's data straight away; the messages arrive with the detail.
    this.selected.set(this.tickets().find((t) => t.id === id) ?? null);
    this.api.get(id).subscribe({
      next: (ticket) => {
        if (this.selectedId() === id) this.selected.set(ticket);
      },
      error: (err) => this.detailError.set(apiErrorMessage(err, 'Couldn’t load this ticket.')),
    });
  }

  /** PATCH one field, then refresh the row, the counters and the detail. */
  change(changes: UpdateTicketRequest): void {
    const ticket = this.selected();
    if (!ticket || !this.canEdit) return;
    this.saving.set(true);
    this.api.update(ticket.id, changes).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.selected.set({
          ...updated,
          messages: updated.messages.length ? updated.messages : ticket.messages,
        });
        this.tickets.update((list) =>
          list.map((t) => (t.id === updated.id ? { ...updated, messages: [] } : t)),
        );
        this.loadSummary();
        this.showToast(`${updated.reference || 'Ticket'} updated`);
      },
      error: (err) => {
        this.saving.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t update the ticket.'), true);
        // Put the dropdowns back to what the server has.
        this.selected.set({ ...ticket });
      },
    });
  }

  setStatus(value: string): void {
    this.change({ status: value as TicketStatus });
  }

  setPriority(value: string): void {
    this.change({ priority: value as TicketPriority });
  }

  setCategory(value: string): void {
    this.change({ category: value as TicketCategory });
  }

  setAssignee(value: string): void {
    this.change({ assigneeId: value || null });
  }

  /** The current assignee as an option even if they're not in the assignee list. */
  readonly assigneeOptions = computed(() => {
    const list = this.assignees();
    const current = this.selected()?.assignee;
    return current && current.id && !list.some((a) => a.id === current.id)
      ? [...list, { id: current.id, name: current.name, role: '', openCount: null }]
      : list;
  });

  // ---------- Reply ----------

  readonly replyForm = this.fb.group({
    // Same limits as POST /super-admin/tickets/{id}/messages.
    body: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(5000)]],
    isInternal: [false],
  });

  sendReply(solve = false): void {
    const ticket = this.selected();
    const { body, isInternal } = this.replyForm.getRawValue();
    if (!ticket || body.trim().length < 2 || this.saving()) return;
    this.saving.set(true);
    this.api
      .reply(ticket.id, {
        body: body.trim(),
        isInternal,
        ...(solve && !isInternal ? { status: 'SOLVED' as const } : {}),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.replyForm.reset();
          this.showToast(
            isInternal ? 'Internal note added' : solve ? 'Reply sent, ticket solved' : 'Reply sent',
          );
          this.open(ticket.id);
          this.loadList();
          this.loadSummary();
        },
        error: (err) => {
          this.saving.set(false);
          this.showToast(apiErrorMessage(err, 'Couldn’t send the reply.'), true);
        },
      });
  }

  // ---------- New ticket ----------

  readonly createOpen = signal(false);
  readonly createErrors = signal<Record<string, string>>({});
  readonly tenantResults = signal<TenantRow[]>([]);
  private tenantTimer?: ReturnType<typeof setTimeout>;

  readonly createForm = this.fb.group({
    adminId: ['', Validators.required],
    // Same limits as POST /super-admin/tickets: the API rejects shorter text with a 400.
    subject: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]],
    body: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(5000)]],
    category: ['TECHNICAL' as TicketCategory],
    priority: ['NORMAL' as TicketPriority],
    assigneeId: [''],
  });

  openCreate(): void {
    this.createForm.reset();
    this.createErrors.set({});
    this.findTenants('');
    this.createOpen.set(true);
  }

  @HostListener('document:keydown.escape')
  closeCreate(): void {
    this.createOpen.set(false);
  }

  findTenants(search: string): void {
    clearTimeout(this.tenantTimer);
    this.tenantTimer = setTimeout(() => {
      this.tenantsApi
        .list({ search: search.trim(), limit: 20, sortBy: 'businessName', sortOrder: 'ASC' })
        .subscribe({ next: ({ data }) => this.tenantResults.set(data), error: () => undefined });
    }, 250);
  }

  createTicket(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }
    const v = this.createForm.getRawValue();
    this.saving.set(true);
    this.createErrors.set({});
    this.api
      .create({
        adminId: v.adminId,
        subject: v.subject.trim(),
        body: v.body.trim(),
        category: v.category,
        priority: v.priority,
        assigneeId: v.assigneeId || null,
      })
      .subscribe({
        next: (ticket) => {
          this.saving.set(false);
          this.createOpen.set(false);
          this.showToast(`${ticket.reference || 'Ticket'} logged`);
          this.loadList();
          this.loadSummary();
          if (ticket.id) this.open(ticket.id);
        },
        error: (err) => {
          this.saving.set(false);
          this.createErrors.set({
            ...apiFieldErrors(err),
            form: apiErrorMessage(err, 'Couldn’t log the ticket.'),
          });
        },
      });
  }

  showError(field: string): boolean {
    const control = this.createForm.get(field);
    return !!control && control.invalid && control.touched;
  }

  // ---------- Display ----------

  priorityClass(priority: TicketPriority): string {
    return {
      URGENT: 'badge-danger',
      HIGH: 'badge-accent',
      NORMAL: 'badge-info',
      LOW: 'badge-neutral',
    }[priority];
  }

  statusClass(status: TicketStatus): string {
    return {
      OPEN: 'badge-info',
      IN_PROGRESS: 'badge-accent',
      WAITING_ON_CUSTOMER: 'badge-warning',
      SOLVED: 'badge-success',
      CLOSED: 'badge-neutral',
    }[status];
  }

  initials(name: string): string {
    return (
      name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]!.toUpperCase())
        .join('') || '?'
    );
  }

  private showToast(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
