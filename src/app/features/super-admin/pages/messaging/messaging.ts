import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { timeAgo } from '../../../../shared/utils/date-format';
import { saveFile } from '../../../../shared/utils/download';
import { MessagingOverview } from '../../models/campaign.model';
import { HealthState, SystemStatus } from '../../models/system.model';
import { CampaignsService } from '../../services/campaigns.service';
import { IndustriesService } from '../../services/industries.service';
import { ApiHealth, SystemService } from '../../services/system.service';
import { CampaignQueue } from './campaign-queue/campaign-queue';
import { MessageLogs } from './message-logs/message-logs';
import { MessagingCosts } from './messaging-costs/messaging-costs';
import { MessagingFilters } from './messaging-filters';
import { MessagingSettingsPanel } from './messaging-settings/messaging-settings';
import { MessagingTemplates } from './messaging-templates/messaging-templates';
import { PeriodPicker } from './period-picker/period-picker';
import { TenantHealth } from './tenant-health/tenant-health';
import { WebhookEvents } from './webhook-events/webhook-events';

export type MessagingTab =
  'review' | 'health' | 'costs' | 'templates' | 'logs' | 'webhooks' | 'settings';

const TABS: { key: MessagingTab; label: string }[] = [
  { key: 'review', label: 'Needs review' },
  { key: 'health', label: 'Tenant health' },
  { key: 'costs', label: 'Costs' },
  { key: 'templates', label: 'Templates' },
  { key: 'logs', label: 'Message log' },
  { key: 'webhooks', label: 'System & webhooks' },
  { key: 'settings', label: 'Settings' },
];

/** Tabs that use the header's period, industry and Export. */
const REPORT_TABS: MessagingTab[] = ['review', 'health', 'costs'];

const EXPORT_NAMES: Partial<Record<MessagingTab, string>> = {
  review: 'campaigns',
  health: 'tenant-health',
  costs: 'message-costs',
};

/**
 * Messaging & health: campaign approvals, tenant health and message costs (with the header
 * cards), plus templates, the message log, system status with webhooks, and settings.
 */
@Component({
  selector: 'app-super-admin-messaging',
  standalone: true,
  imports: [
    DecimalPipe,
    CampaignQueue,
    TenantHealth,
    MessagingCosts,
    MessagingTemplates,
    MessageLogs,
    WebhookEvents,
    MessagingSettingsPanel,
    PeriodPicker,
  ],
  providers: [MessagingFilters],
  templateUrl: './messaging.html',
  styleUrl: './messaging.css',
})
export class Messaging {
  private readonly campaignsApi = inject(CampaignsService);
  private readonly systemApi = inject(SystemService);
  private readonly industriesApi = inject(IndustriesService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tabs = TABS;
  readonly timeAgo = timeAgo;

  readonly canView = this.auth.can('MESSAGING', 'VIEW');

  readonly tab = signal<MessagingTab>(this.initialTab());
  readonly isReportTab = computed(() => REPORT_TABS.includes(this.tab()));
  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  // ---------- Header filters ----------
  /** Period and business type, shared with the report tabs. */
  readonly filters = inject(MessagingFilters);
  readonly industry = this.filters.industry;
  readonly industries = this.filters.industries;
  readonly exporting = signal(false);

  private readonly queue = viewChild(CampaignQueue);
  private readonly health = viewChild(TenantHealth);
  private readonly costs = viewChild(MessagingCosts);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
    if (!this.canView) return;
    // The cards follow the period and business type, wherever they are changed.
    effect(() => {
      this.filters.period();
      this.filters.industry();
      untracked(() => this.loadOverview());
    });
    this.industriesApi.list(true).subscribe({
      next: (list) => this.industries.set(list),
      error: () => this.industries.set([]),
    });
    if (this.tab() === 'webhooks') this.loadStatus();
  }

  private initialTab(): MessagingTab {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'overview') return 'review';
    return TABS.some((t) => t.key === tab) ? (tab as MessagingTab) : 'review';
  }

  setTab(tab: MessagingTab): void {
    this.tab.set(tab);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'review' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (tab === 'webhooks' && !this.status()) this.loadStatus();
  }

  setRange(value: string): void {
    this.filters.setRange(value);
  }

  setIndustry(value: string): void {
    this.filters.setIndustry(value);
  }

  /** "Sent today", "Sent last 7 days", or "Sent · 1 Dec – 15 Dec" for custom dates. */
  readonly sentLabel = computed(() => {
    const label = this.filters.label();
    return this.filters.range() === 'custom' ? `Sent · ${label}` : `Sent ${label.toLowerCase()}`;
  });

  // ---------- Header cards ----------

  readonly overview = signal<MessagingOverview | null>(null);
  readonly overviewError = signal('');
  /** From the review queue, which knows the count before the overview call returns. */
  readonly needsReview = signal<number | null>(null);

  loadOverview(): void {
    this.overviewError.set('');
    this.campaignsApi.overview({ ...this.filters.period(), industry: this.industry() }).subscribe({
      next: (o) => this.overview.set(o),
      error: (err) =>
        this.overviewError.set(apiErrorMessage(err, 'Couldn’t load the messaging figures.')),
    });
  }

  /** Waiting campaigns for the tab badge: the queue's own count, else the overview's. */
  readonly waiting = computed(() => this.needsReview() ?? this.overview()?.waiting ?? null);

  /** Below target is shown in red, at or above in green. */
  readonly deliveryMet = computed(() => {
    const o = this.overview();
    if (!o || o.deliveryRate === null) return null;
    return o.deliveryRate >= (o.deliveryTarget ?? 97);
  });

  // ---------- Export ----------

  exportCsv(): void {
    const tab = this.tab();
    let call: Observable<Blob> | undefined;
    if (tab === 'review') call = this.queue()?.exportCsv();
    else if (tab === 'health') call = this.health()?.exportCsv();
    else if (tab === 'costs') call = this.costs()?.exportCsv();
    if (!call) return;
    this.exporting.set(true);
    call.subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const day = new Date().toISOString().slice(0, 10);
        saveFile(blob, `${EXPORT_NAMES[tab]}-${day}.csv`);
      },
      error: (err) => {
        this.exporting.set(false);
        this.showToast({ message: apiErrorMessage(err, 'Couldn’t export.'), error: true });
      },
    });
  }

  // ---------- System status (System & webhooks tab) ----------

  readonly status = signal<SystemStatus | null>(null);
  readonly statusError = signal('');
  readonly apiHealth = signal<ApiHealth | null>(null);

  loadStatus(): void {
    this.statusError.set('');
    this.systemApi.health().subscribe((h) => this.apiHealth.set(h));
    this.systemApi.status().subscribe({
      next: (s) => this.status.set(s),
      error: (err) => this.statusError.set(apiErrorMessage(err, 'Couldn’t load system status.')),
    });
  }

  readonly checksOk = computed(
    () => this.status()?.checks.filter((c) => c.state === 'OK').length ?? 0,
  );

  /** Picks a tile icon from the check's key ("database", "integrations.whatsapp", "webhooks.last24Hours" …). */
  checkIcon(key: string): 'db' | 'chat' | 'pay' | 'hook' | 'speed' | 'clock' | 'plug' | 'pulse' {
    const k = key.toLowerCase();
    if (/database|\bdb\b|postgres|redis/.test(k)) return 'db';
    if (/webhook/.test(k)) return 'hook';
    if (/whatsapp|message|sms|email|smtp/.test(k)) return 'chat';
    if (/razorpay|payment|subscription|billing/.test(k)) return 'pay';
    if (/latency|request|api/.test(k)) return 'speed';
    if (/job|task|cron|process|queue|reminder/.test(k)) return 'clock';
    if (/integration/.test(k)) return 'plug';
    return 'pulse';
  }

  tone(state: HealthState): string {
    return { OK: 'success', DEGRADED: 'warning', DOWN: 'danger', UNKNOWN: 'neutral' }[state];
  }

  stateLabel(state: HealthState): string {
    return { OK: 'Normal', DEGRADED: 'Check', DOWN: 'Down', UNKNOWN: 'Unknown' }[state];
  }

  // ---------- Toast (children report through this) ----------

  showToast(event: { message: string; error?: boolean }): void {
    clearTimeout(this.toastTimer);
    this.toast.set(event.message);
    this.toastError.set(!!event.error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
    // An approval or a pause changes the header cards.
    if (!event.error && this.isReportTab()) this.loadOverview();
  }
}
