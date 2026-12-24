import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { PaginationMeta, PlatformRole } from '../../../../core/models/api.model';
import { apiErrorMessage } from '../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../shared/utils/date-format';
import { saveFile } from '../../../../shared/utils/download';
import { AuditLogEntry, AuditLogFilters, AuditLogQuery } from '../../models/audit.model';
import { PLATFORM_ROLE_LABELS } from '../../models/staff.model';
import { AuditService } from '../../services/audit.service';
import {
  auditActor,
  auditChange,
  auditChangeList,
  auditTarget,
  auditTone,
  showValue,
} from '../../utils/audit-format';

const PAGE_SIZE = 25;

const RANGES = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
  { days: 0, label: 'All time' },
];

/** Read-only record of every admin action: who did it, to what, and what changed. */
@Component({
  selector: 'app-super-admin-audit',
  standalone: true,
  templateUrl: './audit.html',
  styleUrl: './audit.css',
})
export class Audit {
  private readonly route = inject(ActivatedRoute);
  private readonly auditApi = inject(AuditService);

  readonly ranges = RANGES;
  readonly formatDateTime = formatDateTime;

  readonly entries = signal<AuditLogEntry[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly exporting = signal(false);
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly filterOptions = signal<AuditLogFilters>({ actions: [], staff: [] });

  // Other pages link here pre-filtered: ?action=FLAG_RULE_CHANGED, ?adminId=…&tenant=Name.
  private readonly query = this.route.snapshot.queryParamMap;
  readonly search = signal(this.query.get('search') ?? '');
  readonly actorId = signal(this.query.get('actorId') ?? '');
  readonly action = signal(this.query.get('action') ?? '');
  readonly adminId = signal(this.query.get('adminId') ?? '');
  /** Display name for the tenant filter, passed along by the linking page. */
  readonly tenantLabel = signal(this.query.get('tenant') ?? '');
  /** Linked views show all time, so older history isn't hidden. */
  readonly rangeDays = signal(this.query.keys.length ? 0 : 7);
  readonly page = signal(1);

  readonly hasFilters = computed(
    () => !!this.search().trim() || !!this.actorId() || !!this.action() || !!this.adminId(),
  );

  constructor() {
    this.load();
    this.auditApi.filters().subscribe({
      next: (options) => this.filterOptions.set(options),
      // The dropdowns just stay empty; the log itself still works.
      error: () => undefined,
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
  }

  /** The filters as API query params (shared by the list and the export). */
  filters(): Omit<AuditLogQuery, 'page' | 'limit'> {
    const days = this.rangeDays();
    return {
      search: this.search().trim(),
      actorId: this.actorId(),
      action: this.action(),
      adminId: this.adminId(),
      from: days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined,
    };
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.auditApi.list({ ...this.filters(), page: this.page(), limit: PAGE_SIZE }).subscribe({
      next: ({ data, meta }) => {
        this.entries.set(data);
        this.meta.set(meta);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorMessage(err, 'Couldn’t load the audit log.'));
        this.loading.set(false);
      },
    });
  }

  set(kind: 'search' | 'staff' | 'action' | 'range', value: string): void {
    if (kind === 'search') {
      this.search.set(value);
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.reload(), 300);
      return;
    }
    if (kind === 'staff') this.actorId.set(value);
    if (kind === 'action') this.action.set(value);
    if (kind === 'range') this.rangeDays.set(Number(value));
    this.reload();
  }

  clearTenant(): void {
    this.adminId.set('');
    this.tenantLabel.set('');
    this.reload();
  }

  clear(): void {
    this.search.set('');
    this.actorId.set('');
    this.action.set('');
    this.adminId.set('');
    this.tenantLabel.set('');
    this.reload();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  private reload(): void {
    this.page.set(1);
    this.load();
  }

  readonly rangeLabel = computed(() => {
    const m = this.meta();
    if (!m || !m.totalRecords) return '0 entries';
    const start = (m.page - 1) * m.limit + 1;
    return `${start}–${Math.min(start + m.limit - 1, m.totalRecords)} of ${m.totalRecords}`;
  });

  // ---------- Display ----------

  readonly who = auditActor;
  readonly target = auditTarget;
  readonly change = auditChange;
  readonly changeList = auditChangeList;
  readonly tone = auditTone;

  roleLabel(role: PlatformRole | null): string {
    return role ? PLATFORM_ROLE_LABELS[role] : '';
  }

  metadataList(entry: AuditLogEntry): { key: string; value: string }[] {
    return Object.entries(entry.metadata ?? {}).map(([key, value]) => ({
      key,
      value: showValue(value),
    }));
  }

  /** Only the first and last parts of an IP are shown: 103.48.6.12 → 103.x.x.12. */
  maskIp(ip: string | null): string {
    if (!ip) return '—';
    const v4 = ip.replace(/^::ffff:/, '');
    const parts = v4.split('.');
    if (parts.length === 4) return `${parts[0]}.x.x.${parts[3]}`;
    const groups = ip.split(':').filter(Boolean);
    return groups.length > 2 ? `${groups[0]}:…:${groups[groups.length - 1]}` : ip;
  }

  // ---------- Detail ----------

  readonly selected = signal<AuditLogEntry | null>(null);

  open(entry: AuditLogEntry): void {
    this.selected.set(entry);
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.selected.set(null);
  }

  // ---------- Export ----------

  exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.auditApi.export(this.filters()).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveFile(blob, `koowner-audit-log-${new Date().toISOString().slice(0, 10)}.csv`);
        // The export is itself audited, so refresh to show that entry.
        if (this.page() === 1) this.load();
      },
      error: (err) => {
        this.exporting.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t export the audit log.'));
      },
    });
  }

  private showToast(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 5000);
  }
}
