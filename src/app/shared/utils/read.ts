/**
 * Helpers for reading API responses whose fields the OpenAPI spec leaves untyped
 * ("object"). Each looks a value up under several likely names, so a renamed field
 * shows as empty instead of breaking the page.
 */

export type Raw = Record<string, unknown>;

export function isObject(value: unknown): value is Raw {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The first non-empty value at any of the dotted `paths`. */
export function at(raw: unknown, ...paths: string[]): unknown {
  for (const path of paths) {
    let value: unknown = raw;
    for (const key of path.split('.')) value = isObject(value) ? value[key] : undefined;
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

/** The first number at any of `paths`, also from a decimal string such as "499.00". */
export function num(raw: unknown, ...paths: string[]): number | null {
  for (const path of paths) {
    const value = at(raw, path);
    const n = typeof value === 'string' ? Number(value) : value;
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  }
  return null;
}

/** The first string (or number, as text) at any of `paths`; '' when there is none. */
export function str(raw: unknown, ...paths: string[]): string {
  for (const path of paths) {
    const value = at(raw, path);
    if (typeof value === 'string' || typeof value === 'number') return String(value);
  }
  return '';
}

/** The first boolean at any of `paths`; `null` when there is none. */
export function bool(raw: unknown, ...paths: string[]): boolean | null {
  for (const path of paths) {
    const value = at(raw, path);
    if (typeof value === 'boolean') return value;
  }
  return null;
}

/** `raw` itself if it's an array, else the first array found at `paths`. */
export function list(raw: unknown, ...paths: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  for (const path of paths) {
    const value = at(raw, path);
    if (Array.isArray(value)) return value;
  }
  return [];
}

/** A `{ key: number }` map (e.g. `meta.tabs`), ignoring anything that isn't a number. */
export function counts(raw: unknown, path: string): Record<string, number> {
  const value = at(raw, path);
  const result: Record<string, number> = {};
  if (isObject(value)) {
    for (const [key, n] of Object.entries(value)) {
      const parsed = isObject(n) ? num(n, 'count', 'total') : Number(n);
      if (parsed !== null && typeof n !== 'boolean' && Number.isFinite(parsed))
        result[key] = parsed;
    }
  }
  return result;
}

/** A person or business reference: `{ id, name }` from whichever fields are present. */
export function ref(raw: unknown): { id: string; name: string } | null {
  if (!isObject(raw)) return null;
  const id = str(raw, 'id', 'adminId', 'userId', 'staffId', 'branchId');
  const name = str(raw, 'businessName', 'name', 'fullName', 'displayName', 'email', 'phone');
  return id || name ? { id, name: name || id } : null;
}
