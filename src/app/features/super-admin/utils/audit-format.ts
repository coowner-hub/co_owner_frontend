import { AuditLogEntry } from '../models/audit.model';
import { PLATFORM_ROLE_LABELS } from '../models/staff.model';

/** Display helpers for audit entries, shared by the Audit log and the per-area history lists. */

/** "Priya Nair" + FINANCE → "Priya (Finance)"; no actor → "System". */
export function auditActor(entry: AuditLogEntry): string {
  if (!entry.actor) return 'System';
  const first = entry.actor.name.split(' ')[0];
  const role = entry.actor.platformRole;
  return role ? `${first} (${PLATFORM_ROLE_LABELS[role]})` : first;
}

export function auditTarget(entry: AuditLogEntry): string {
  return entry.targetLabel || entry.entityId || entry.entity;
}

/** Each changed field with its before and after values. */
export function auditChangeList(
  entry: AuditLogEntry,
): { field: string; from: string; to: string }[] {
  return Object.entries(entry.changes ?? {}).map(([field, value]) => {
    const diff = (value ?? {}) as { from?: unknown; to?: unknown };
    const isDiff = typeof value === 'object' && value !== null && ('from' in diff || 'to' in diff);
    return {
      field,
      from: isDiff ? showValue(diff.from) : '—',
      to: isDiff ? showValue(diff.to) : showValue(value),
    };
  });
}

/** The summary if the API wrote one, else the changed fields ("price: 18000 → 20000"). */
export function auditChange(entry: AuditLogEntry): string {
  if (entry.summary) return entry.summary;
  return auditChangeList(entry)
    .map((c) => `${c.field}: ${c.from} → ${c.to}`)
    .join(', ');
}

export type AuditTone = 'info' | 'warning' | 'danger' | 'neutral' | 'success';

/** Tag colour from the action name: red for blocks and losses, amber for money and access, green for things that start or come back. */
export function auditTone(action: string): AuditTone {
  if (/SUSPENDED|REJECTED|CANCELLED|EXPIRED|PAST_DUE|ARCHIVED|DELETED|ENDED/.test(action))
    return 'danger';
  if (/REFUNDED|REMINDER|ROLE_CHANGED|PASSWORD_RESET|OVERRIDE|SCHEDULED/.test(action))
    return 'warning';
  if (/EXPORTED/.test(action)) return 'neutral';
  if (/CREATED|ACTIVATED|VERIFIED|RESTORED|RENEWED|RESUMED|ISSUED|EXTENDED/.test(action))
    return 'success';
  return 'info';
}

export function showValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
