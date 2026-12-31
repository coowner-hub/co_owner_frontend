import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PaginationMeta } from '../../../../core/models/api.model';
import { AuthSession } from '../../../../core/models/auth.model';
import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { formatMoney } from '../../../../shared/utils/money';
import { isObject } from '../../../../shared/utils/read';
import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_TONES,
  CampaignDetail,
  CampaignRow,
  CampaignStatus,
} from '../../models/campaign.model';
import { TenantRow } from '../../models/tenant.model';
import {
  TICKET_PRIORITY_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  Ticket,
  TicketStatus,
} from '../../models/ticket.model';
import { TenantsService } from '../../services/tenants.service';
import { ViewAsProfile, ViewAsService } from '../../services/view-as.service';
import { readCampaignDetail, readCampaignRow } from '../../utils/campaign-read';
import { readTicket } from '../../utils/ticket-read';
import { deviceName } from '../account/account';
import { WaMessage } from '../messaging/wa-message/wa-message';
import { VIEW_AS_REASON } from '../tenants/tenant-detail/tenant-detail';

export type ViewAsTab = 'profile' | 'tickets' | 'marketing';

const TABS: { key: ViewAsTab; label: string }[] = [
  { key: 'profile', label: 'Profile & devices' },
  { key: 'tickets', label: 'Support tickets' },
  { key: 'marketing', label: 'Marketing' },
];

/** "12:05" for 725 seconds. */
export function countdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** "whatsappOptIn" → "Whatsapp opt in". */
export function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The plain values of an untyped settings object, one level of nesting deep, as label/value
 * rows ("Daily limit · 100", "Credit balance · 250"). Lists show how many items they hold.
 */
export function settingRows(raw: unknown, prefix = ''): { label: string; value: string }[] {
  if (!isObject(raw)) return [];
  const rows: { label: string; value: string }[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const label = prefix ? `${prefix} · ${humanize(key)}` : humanize(key);
    if (value === null || value === undefined || value === '') rows.push({ label, value: '—' });
    else if (typeof value === 'boolean') rows.push({ label, value: value ? 'Yes' : 'No' });
    else if (typeof value === 'number' || typeof value === 'string')
      rows.push({ label, value: String(value) });
    else if (Array.isArray(value))
      rows.push({ label, value: `${value.length} item${value.length === 1 ? '' : 's'}` });
    else if (!prefix) rows.push(...settingRows(value, humanize(key)));
  }
  return rows;
}

/**
 * View as tenant: open a read-only session (started here, from a tenant's drawer, or pasted)
 * and see the owner's account through the tenant-side API with that token.
 */
@Component({
  selector: 'app-super-admin-view-as',
  standalone: true,
  imports: [RouterLink, WaMessage],
  templateUrl: './view-as.html',
  styleUrl: './view-as.css',
})
export class ViewAs {
  readonly viewAs = inject(ViewAsService);
  private readonly tenantsApi = inject(TenantsService);
  private readonly auth = inject(AuthService);

  readonly tabs = TABS;
  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;
  readonly formatMoney = formatMoney;
  readonly deviceName = deviceName;
  readonly countdown = countdown;
  readonly ticketStatuses = TICKET_STATUSES;
  readonly ticketStatusLabels = TICKET_STATUS_LABELS;
  readonly priorityLabels = TICKET_PRIORITY_LABELS;

  readonly canStart = this.auth.can('TENANTS', 'FULL');
  readonly session = this.viewAs.session;

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toastTimer);
      clearTimeout(this.searchTimer);
    });
    if (this.canStart) this.searchTenants();
    // A new session (started here, from a tenant, or pasted) opens on its profile.
    effect(() => {
      const s = this.session();
      untracked(() => {
        this.resetData();
        if (s) this.setTab('profile');
      });
    });
  }

  // ---------- Start a session ----------

  readonly tenantSearch = signal('');
  readonly tenantResults = signal<TenantRow[] | null>(null);
  readonly tenantError = signal('');
  readonly startingId = signal<string | null>(null);

  setTenantSearch(value: string): void {
    this.tenantSearch.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.searchTenants(), 300);
  }

  searchTenants(): void {
    this.tenantError.set('');
    this.tenantsApi.list({ search: this.tenantSearch().trim(), limit: 8 }).subscribe({
      next: (page) => this.tenantResults.set(page.data),
      error: (err) => {
        this.tenantResults.set([]);
        this.tenantError.set(apiErrorMessage(err, 'Couldn’t load tenants.'));
      },
    });
  }

  tenantName(t: TenantRow): string {
    return t.businessName || t.name || t.email;
  }

  start(t: TenantRow): void {
    if (this.startingId()) return;
    this.startingId.set(t.id);
    this.viewAs.start({ id: t.id, name: this.tenantName(t) }, VIEW_AS_REASON).subscribe({
      next: () => {
        this.startingId.set(null);
        this.showToast('Read-only session started for 15 minutes');
      },
      error: (err) => {
        this.startingId.set(null);
        this.showToast(apiErrorMessage(err, 'Couldn’t start a session.'), true);
      },
    });
  }

  // ---------- Paste a token ----------

  readonly pasted = signal('');
  readonly pasteError = signal('');
  readonly opening = signal(false);

  openPasted(): void {
    const token = this.pasted().trim();
    if (!token || this.opening()) {
      if (!token) this.pasteError.set('Paste the token first.');
      return;
    }
    this.opening.set(true);
    this.pasteError.set('');
    this.viewAs.openToken(token).subscribe({
      next: () => {
        this.opening.set(false);
        this.pasted.set('');
      },
      error: (err) => {
        this.opening.set(false);
        this.pasteError.set(
          err instanceof Error && !('status' in err)
            ? err.message
            : apiErrorMessage(err, 'Couldn’t open this token.'),
        );
      },
    });
  }

  // ---------- Session bar ----------

  readonly ending = signal(false);

  /** Under a minute left: the bar turns red. */
  readonly endingSoon = computed(() => {
    const left = this.viewAs.secondsLeft();
    return left !== null && left < 60;
  });

  end(): void {
    if (this.ending()) return;
    this.ending.set(true);
    this.viewAs.end().subscribe({
      next: () => this.ending.set(false),
      error: (err) => {
        this.ending.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t end the session.'), true);
      },
    });
  }

  copyToken(): void {
    const token = this.session()?.token;
    if (!token) return;
    navigator.clipboard?.writeText(token).then(
      () => this.showToast('Token copied. It only allows viewing (GET).'),
      () => this.showToast('Couldn’t copy the token.', true),
    );
  }

  // ---------- Tabs ----------

  readonly tab = signal<ViewAsTab>('profile');

  setTab(tab: ViewAsTab): void {
    this.tab.set(tab);
    if (tab === 'profile' && !this.profile()) this.loadProfile();
    if (tab === 'tickets' && !this.tickets()) this.loadTickets();
    if (tab === 'marketing' && !this.campaigns()) this.loadMarketing();
  }

  private resetData(): void {
    this.profile.set(null);
    this.devices.set(null);
    this.profileError.set('');
    this.tickets.set(null);
    this.ticketsMeta.set(null);
    this.ticketsError.set('');
    this.ticketStatus.set('');
    this.openTicket.set(null);
    this.settings.set(null);
    this.settingsError.set('');
    this.campaigns.set(null);
    this.campaignsError.set('');
    this.openCampaign.set(null);
  }

  // ---------- Profile & devices ----------

  readonly profile = signal<ViewAsProfile | null>(null);
  readonly devices = signal<AuthSession[] | null>(null);
  readonly profileError = signal('');

  loadProfile(): void {
    this.profileError.set('');
    this.viewAs.profile().subscribe({
      next: (p) => this.profile.set(p),
      error: (err) =>
        this.profileError.set(apiErrorMessage(err, 'Couldn’t load the owner’s profile.')),
    });
    this.viewAs.devices().subscribe({
      next: (list) => this.devices.set(list),
      error: () => this.devices.set([]),
    });
  }

  // ---------- Support tickets ----------

  readonly tickets = signal<Ticket[] | null>(null);
  readonly ticketsMeta = signal<PaginationMeta | null>(null);
  readonly ticketsError = signal('');
  readonly ticketStatus = signal<TicketStatus | ''>('');
  readonly openTicket = signal<Ticket | null>(null);
  readonly ticketLoading = signal(false);

  loadTickets(page = 1): void {
    this.ticketsError.set('');
    this.viewAs.tickets({ status: this.ticketStatus(), page, limit: 20 }).subscribe({
      next: ({ data, meta }) => {
        const rows = data.map(readTicket);
        this.tickets.set(page === 1 ? rows : [...(this.tickets() ?? []), ...rows]);
        this.ticketsMeta.set(meta);
      },
      error: (err) => {
        this.tickets.set([]);
        this.ticketsError.set(apiErrorMessage(err, 'Couldn’t load the tenant’s tickets.'));
      },
    });
  }

  setTicketStatus(value: string): void {
    this.ticketStatus.set(value as TicketStatus | '');
    this.openTicket.set(null);
    this.loadTickets();
  }

  showTicket(t: Ticket): void {
    if (this.openTicket()?.id === t.id) {
      this.openTicket.set(null);
      return;
    }
    this.openTicket.set(t);
    this.ticketLoading.set(true);
    this.viewAs.ticket(t.id).subscribe({
      next: (raw) => {
        this.ticketLoading.set(false);
        if (this.openTicket()?.id === t.id) this.openTicket.set({ ...t, ...readTicket(raw) });
      },
      error: (err) => {
        this.ticketLoading.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t load the ticket.'), true);
      },
    });
  }

  ticketTone(status: TicketStatus): string {
    return (
      (
        {
          OPEN: 'info',
          IN_PROGRESS: 'warning',
          WAITING_ON_CUSTOMER: 'neutral',
          SOLVED: 'success',
          CLOSED: 'neutral',
        } as Record<string, string>
      )[status] ?? 'neutral'
    );
  }

  // ---------- Marketing ----------

  readonly settings = signal<{ label: string; value: string }[] | null>(null);
  readonly settingsError = signal('');
  readonly campaigns = signal<CampaignRow[] | null>(null);
  readonly campaignsError = signal('');
  readonly openCampaign = signal<CampaignDetail | null>(null);
  readonly campaignLoading = signal<string | null>(null);

  loadMarketing(): void {
    this.settingsError.set('');
    this.campaignsError.set('');
    this.viewAs.marketingSettings().subscribe({
      next: (raw) => this.settings.set(settingRows(raw)),
      error: (err) => {
        this.settings.set([]);
        this.settingsError.set(apiErrorMessage(err, 'Couldn’t load the marketing settings.'));
      },
    });
    this.viewAs.campaigns({ limit: 50 }).subscribe({
      next: ({ data }) => this.campaigns.set(data.map(readCampaignRow)),
      error: (err) => {
        this.campaigns.set([]);
        this.campaignsError.set(apiErrorMessage(err, 'Couldn’t load the campaigns.'));
      },
    });
  }

  showCampaign(c: CampaignRow): void {
    if (this.openCampaign()?.id === c.id) {
      this.openCampaign.set(null);
      return;
    }
    this.campaignLoading.set(c.id);
    this.viewAs.campaign(c.id).subscribe({
      next: (raw) => {
        this.campaignLoading.set(null);
        this.openCampaign.set(readCampaignDetail(raw));
      },
      error: (err) => {
        this.campaignLoading.set(null);
        this.showToast(apiErrorMessage(err, 'Couldn’t load the campaign.'), true);
      },
    });
  }

  campaignLabel(status: string): string {
    return CAMPAIGN_STATUS_LABELS[status as CampaignStatus] ?? humanize(status);
  }

  campaignTone(status: string): string {
    return CAMPAIGN_STATUS_TONES[status as CampaignStatus] ?? 'neutral';
  }

  private showToast(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
