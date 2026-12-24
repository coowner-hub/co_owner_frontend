import { at, bool, isObject, list, num, ref, str } from '../../../shared/utils/read';
import {
  DeliveryQuality,
  MessagingSettings,
  MessagingSummary,
  MessagingTenant,
  PurposeInfo,
} from '../models/messaging.model';
import { HealthCheck, HealthState, SystemStatus } from '../models/system.model';

/**
 * A rate as a percentage with one decimal. Worked out from the counts when they're there,
 * since the API's own rate may be a fraction (0.978) or a percentage (97.8).
 */
export function rate(part: number, whole: number, fromApi: number | null): number | null {
  if (whole > 0) return Math.round((part / whole) * 1000) / 10;
  if (fromApi === null) return null;
  return Math.round((fromApi <= 1 ? fromApi * 100 : fromApi) * 10) / 10;
}

export function readMessagingSummary(data: unknown): MessagingSummary {
  const total = num(data, 'total') ?? 0;
  const sent = num(data, 'sent') ?? 0;
  const delivered = num(data, 'delivered') ?? 0;
  const read = num(data, 'read') ?? 0;
  const failed = num(data, 'failed') ?? 0;
  // Delivered counts against what WhatsApp accepted; failures against everything attempted.
  const accepted = sent || total;
  return {
    total,
    sent,
    delivered,
    read,
    failed,
    deliveryRate: rate(delivered, accepted, num(data, 'deliveryRate')),
    readRate: rate(read, delivered, num(data, 'readRate')),
    failureRate: rate(failed, total || sent + failed, num(data, 'failureRate')),
    cost: num(data, 'cost', 'cost.total', 'totalCost', 'estimatedCost', 'cost.amount'),
    byDay: list(data, 'byDay', 'days', 'daily').map((d) => ({
      date: str(d, 'date', 'day'),
      sent: num(d, 'sent', 'total') ?? 0,
      delivered: num(d, 'delivered') ?? 0,
      failed: num(d, 'failed') ?? 0,
    })),
    byPurpose: list(data, 'byPurpose', 'purposes').map((p) => ({
      purpose: str(p, 'purpose', 'key', 'name') || 'OTHER',
      total: num(p, 'total', 'sent', 'count') ?? 0,
      failed: num(p, 'failed') ?? 0,
    })),
  };
}

export function readMessagingTenant(row: unknown): MessagingTenant {
  const tenant = ref(at(row, 'admin', 'tenant'));
  const total = num(row, 'total', 'sent', 'count') ?? 0;
  const delivered = num(row, 'delivered') ?? 0;
  const failed = num(row, 'failed') ?? 0;
  const quality = str(row, 'quality', 'grade').toUpperCase();
  return {
    tenantId: tenant?.id || str(row, 'adminId', 'tenantId', 'id'),
    name: tenant?.name || str(row, 'businessName', 'name', 'tenantName') || 'Unknown tenant',
    total,
    delivered,
    failed,
    deliveryRate: rate(delivered, num(row, 'sent') ?? total, num(row, 'deliveryRate')),
    failureRate: rate(failed, total, num(row, 'failureRate')),
    cost: num(row, 'cost', 'cost.total', 'estimatedCost'),
    quality: (['HIGH', 'MEDIUM', 'LOW'].includes(quality) ? quality : 'MEDIUM') as DeliveryQuality,
  };
}

export function readSettings(data: unknown): MessagingSettings {
  return {
    whatsappEnabled: bool(data, 'whatsappEnabled') ?? false,
    whatsappConfigured: bool(data, 'whatsappConfigured') ?? false,
    templatesConfigured: bool(data, 'templatesConfigured') ?? false,
    defaultCountryCode: str(data, 'defaultCountryCode') || '91',
    marketingRate: num(data, 'marketingRate', 'rates.marketing'),
    utilityRate: num(data, 'utilityRate', 'rates.utility'),
    authenticationRate: num(data, 'authenticationRate', 'rates.authentication'),
  };
}

export function readPurposes(data: unknown): PurposeInfo[] {
  return list(data, 'purposes', 'items').map((p) => {
    const purpose = typeof p === 'string' ? p : str(p, 'purpose', 'key', 'code', 'name');
    const variables = list(p, 'variables', 'params', 'placeholders').map((v) =>
      typeof v === 'string' ? v : str(v, 'name', 'label', 'key', 'description'),
    );
    return {
      purpose,
      label: str(p, 'label', 'title') || purpose,
      description: str(p, 'description', 'summary', 'when'),
      variables,
    };
  });
}

// ---------- System status ----------

const OK_WORDS = ['OK', 'UP', 'HEALTHY', 'PASS', 'RUNNING', 'CONFIGURED', 'OPERATIONAL', 'NORMAL'];
const WARN_WORDS = ['DEGRADED', 'WARN', 'WARNING', 'SLOW', 'STALE', 'PARTIAL', 'NOT_CONFIGURED'];
const DOWN_WORDS = ['DOWN', 'FAIL', 'FAILED', 'ERROR', 'CRITICAL', 'UNHEALTHY'];

function state(word: string): HealthState {
  const w = word.toUpperCase();
  if (OK_WORDS.includes(w)) return 'OK';
  if (WARN_WORDS.includes(w)) return 'DEGRADED';
  if (DOWN_WORDS.includes(w)) return 'DOWN';
  return 'UNKNOWN';
}

/** "subscriptionJob" → "Subscription job", "p95" stays. */
function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  const fixed = words.replace(/\bapi\b/g, 'API').replace(/\bdb\b/g, 'database');
  return fixed.charAt(0).toUpperCase() + fixed.slice(1);
}

const LABELS: Record<string, string> = {
  database: 'Database',
  db: 'Database',
  whatsapp: 'WhatsApp',
  razorpay: 'Razorpay',
  email: 'E-mail',
  smtp: 'E-mail',
  latency: 'API latency',
  requestLatency: 'API latency',
  requests: 'API latency',
  subscriptionJob: 'Subscription job',
  backgroundTasks: 'Background tasks',
  webhooks: 'Webhooks',
  messages: 'Failed messages, 24 h',
  failedMessages: 'Failed messages, 24 h',
  reminders: 'Failed reminders, 24 h',
};

function ago(iso: string): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return iso;
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

/** One status tile from a section of the status response. */
function check(key: string, value: unknown): HealthCheck | null {
  const label = LABELS[key] ?? humanize(key);
  if (typeof value === 'boolean') {
    return {
      key,
      label,
      value: value ? 'Configured' : 'Not configured',
      detail: '',
      state: value ? 'OK' : 'DEGRADED',
    };
  }
  if (typeof value === 'number') {
    return { key, label, value: String(value), detail: '', state: 'OK' };
  }
  if (typeof value === 'string') {
    return { key, label, value: humanize(value), detail: '', state: state(value) };
  }
  if (!isObject(value)) return null;

  const parts: string[] = [];
  let shown = '';
  const latency = num(value, 'latencyMs', 'latency', 'ms', 'responseMs');
  const p50 = num(value, 'p50', 'p50Ms');
  const p95 = num(value, 'p95', 'p95Ms');
  const p99 = num(value, 'p99', 'p99Ms');
  const failed = num(value, 'failed24h', 'failedLast24h', 'failed', 'failures', 'errors');
  const pending = num(value, 'pending', 'queued', 'backlog', 'waiting');
  const running = num(value, 'running', 'active');
  const configured = bool(value, 'configured', 'enabled');
  const lastRun = str(value, 'lastRunAt', 'lastRun', 'finishedAt', 'lastSuccessAt');
  const errorRate = num(value, 'errorRate', 'failureRate');

  if (p95 !== null) {
    shown = `${Math.round(p95)} ms`;
    if (p50 !== null) parts.push(`p50 ${Math.round(p50)} ms`);
    if (p99 !== null) parts.push(`p99 ${Math.round(p99)} ms`);
    parts.unshift('p95');
  } else if (latency !== null) {
    shown = `${Math.round(latency)} ms`;
  } else if (failed !== null) {
    shown = `${failed} failed`;
  } else if (pending !== null) {
    shown = `${pending} waiting`;
  } else if (lastRun) {
    shown = ago(lastRun);
  } else if (configured !== null) {
    shown = configured ? 'Configured' : 'Not configured';
  }
  if (pending !== null && !shown.endsWith('waiting')) parts.push(`${pending} waiting`);
  if (running !== null) parts.push(`${running} running`);
  if (errorRate !== null)
    parts.push(`${errorRate <= 1 ? Math.round(errorRate * 1000) / 10 : errorRate}% errors`);
  if (lastRun && !shown.endsWith('ago')) parts.push(`last run ${ago(lastRun)}`);
  const message = str(value, 'message', 'error', 'note', 'detail');
  if (message) parts.push(message);

  const word = str(value, 'status', 'state', 'health');
  let s: HealthState = word ? state(word) : 'UNKNOWN';
  if (s === 'UNKNOWN') {
    if (configured === false) s = 'DEGRADED';
    else if (failed !== null && failed > 0) s = 'DEGRADED';
    else if (shown || word) s = 'OK';
  }
  // An unfamiliar section: show its own numbers ("received 4 · processed 4") rather than a dash.
  if (!shown && !word) {
    const counts = Object.entries(value).filter(
      ([k, v]) => typeof v === 'number' && !['p50', 'p95', 'p99'].includes(k),
    ) as [string, number][];
    if (counts.length) {
      shown = `${counts[0][1]} ${humanize(counts[0][0]).toLowerCase()}`;
      parts.push(...counts.slice(1).map(([k, v]) => `${v} ${humanize(k).toLowerCase()}`));
      if (s === 'UNKNOWN') s = 'OK';
    }
  }
  if (!shown) shown = word ? humanize(word) : '—';
  return { key, label, value: shown, detail: parts.join(' · '), state: s };
}

/** Builds tiles from whatever sections the status response has. */
export function readSystemStatus(data: unknown): SystemStatus {
  const checks: HealthCheck[] = [];
  const skip = new Set([
    'status',
    'state',
    'issues',
    'checkedAt',
    'timestamp',
    'generatedAt',
    'version',
    'uptime',
  ]);
  if (isObject(data)) {
    for (const [key, value] of Object.entries(data)) {
      if (skip.has(key)) continue;
      // A group like `integrations: { whatsapp: {...}, razorpay: {...} }` becomes one tile each.
      if (
        isObject(value) &&
        !at(value, 'status', 'state') &&
        Object.values(value).length > 0 &&
        Object.values(value).every((v) => isObject(v) || typeof v === 'boolean')
      ) {
        const group = LABELS[key] ?? humanize(key);
        for (const [child, inner] of Object.entries(value)) {
          const tile = check(child, inner);
          // "last24Hours" alone says nothing: keep the section it came from.
          if (tile)
            checks.push({
              ...tile,
              key: `${key}.${child}`,
              label: LABELS[child] ? tile.label : `${group} · ${tile.label.toLowerCase()}`,
            });
        }
        continue;
      }
      const tile = check(key, value);
      if (tile) checks.push(tile);
    }
  }
  const issues = list(data, 'issues', 'problems').map((i) =>
    typeof i === 'string' ? i : str(i, 'message', 'detail', 'description', 'code'),
  );
  const overall = state(str(data, 'status', 'state'));
  return {
    status:
      overall !== 'UNKNOWN'
        ? overall
        : checks.some((c) => c.state === 'DOWN')
          ? 'DOWN'
          : checks.some((c) => c.state === 'DEGRADED') || issues.length
            ? 'DEGRADED'
            : 'OK',
    issues: issues.filter(Boolean),
    checks,
    checkedAt: str(data, 'checkedAt', 'timestamp', 'generatedAt'),
  };
}
