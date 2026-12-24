import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../../../core/services/auth.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { formatMoney } from '../../../../shared/utils/money';
import {
  MESSAGE_PURPOSE_LABELS,
  MessagePurpose,
  MessagingSummary,
  MessagingTenant,
} from '../../models/messaging.model';
import { HealthState, SystemStatus } from '../../models/system.model';
import { MessagingService } from '../../services/messaging.service';
import { ApiHealth, SystemService } from '../../services/system.service';
import { MessageLogs } from './message-logs/message-logs';
import { MessagingSettingsPanel } from './messaging-settings/messaging-settings';
import { MessagingTemplates } from './messaging-templates/messaging-templates';
import { WebhookEvents } from './webhook-events/webhook-events';

export type MessagingTab = 'overview' | 'templates' | 'logs' | 'webhooks' | 'settings';
const TABS: { key: MessagingTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'templates', label: 'Templates' },
  { key: 'logs', label: 'Message log' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'settings', label: 'Settings' },
];

const RANGES = [
  { days: 1, label: 'Today' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

/** Start of today (local) minus `days - 1` days, so "Today" means since midnight. */
export function rangeStart(days: number, now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

/** WhatsApp delivery, per-tenant numbers, templates, message log, webhooks and system status. */
@Component({
  selector: 'app-super-admin-messaging',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    MessagingTemplates,
    MessageLogs,
    WebhookEvents,
    MessagingSettingsPanel,
  ],
  templateUrl: './messaging.html',
  styleUrl: './messaging.css',
})
export class Messaging {
  private readonly api = inject(MessagingService);
  private readonly systemApi = inject(SystemService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tabs = TABS;
  readonly ranges = RANGES;
  readonly formatMoney = formatMoney;
  readonly formatDateTime = formatDateTime;
  readonly timeAgo = timeAgo;

  readonly canView = this.auth.can('MESSAGING', 'VIEW');

  readonly tab = signal<MessagingTab>(this.initialTab());
  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
    if (!this.canView) return;
    this.loadStatus();
    this.loadDelivery();
  }

  private initialTab(): MessagingTab {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    return TABS.some((t) => t.key === tab) ? (tab as MessagingTab) : 'overview';
  }

  setTab(tab: MessagingTab): void {
    this.tab.set(tab);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'overview' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  // ---------- System status ----------

  readonly status = signal<SystemStatus | null>(null);
  readonly statusError = signal('');

  readonly health = signal<ApiHealth | null>(null);

  loadStatus(): void {
    this.statusError.set('');
    this.systemApi.health().subscribe((h) => this.health.set(h));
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

  // ---------- Delivery ----------

  readonly rangeDays = signal(7);
  readonly summary = signal<MessagingSummary | null>(null);
  readonly summaryError = signal('');
  readonly tenants = signal<MessagingTenant[] | null>(null);
  readonly tenantsError = signal('');

  setRange(days: number): void {
    this.rangeDays.set(days);
    this.loadDelivery();
  }

  loadDelivery(): void {
    const from = rangeStart(this.rangeDays()).toISOString();
    this.summaryError.set('');
    this.tenantsError.set('');
    this.api.summary({ from }).subscribe({
      next: (s) => this.summary.set(s),
      error: (err) =>
        this.summaryError.set(apiErrorMessage(err, 'Couldn’t load delivery figures.')),
    });
    this.api.tenants({ from, limit: 10 }).subscribe({
      next: ({ data }) => this.tenants.set(data),
      error: (err) => this.tenantsError.set(apiErrorMessage(err, 'Couldn’t load tenant numbers.')),
    });
  }

  readonly rangeLabel = computed(
    () => RANGES.find((r) => r.days === this.rangeDays())?.label ?? '',
  );

  /** Per-day bars, scaled to the busiest day. */
  readonly days = computed(() => {
    const days = this.summary()?.byDay ?? [];
    const max = Math.max(1, ...days.map((d) => d.sent));
    // Label every day up to two weeks; for longer ranges about ten labels.
    const every = days.length > 14 ? Math.ceil(days.length / 10) : 1;
    return days.map((d, i) => {
      const failedRate = d.sent ? Math.round((d.failed / d.sent) * 1000) / 10 : 0;
      const date = new Date(d.date);
      return {
        ...d,
        label: Number.isNaN(date.getTime())
          ? d.date
          : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        height: (d.sent / max) * 100,
        showLabel: i % every === 0 || i === days.length - 1,
        failedRate,
      };
    });
  });

  readonly costPerMessage = computed(() => {
    const s = this.summary();
    const count = s ? s.sent || s.total : 0;
    return s?.cost != null && count ? s.cost / count : null;
  });

  qualityTone(quality: MessagingTenant['quality']): string {
    return { HIGH: 'success', MEDIUM: 'warning', LOW: 'danger' }[quality];
  }

  qualityLabel(quality: MessagingTenant['quality']): string {
    return { HIGH: 'Green', MEDIUM: 'Medium', LOW: 'Low' }[quality];
  }

  purposeLabel(purpose: string): string {
    return MESSAGE_PURPOSE_LABELS[purpose as MessagePurpose] ?? purpose;
  }

  // ---------- Toast (children report through this) ----------

  showToast(event: { message: string; error?: boolean }): void {
    clearTimeout(this.toastTimer);
    this.toast.set(event.message);
    this.toastError.set(!!event.error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
