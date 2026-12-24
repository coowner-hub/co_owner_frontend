/** An industry pack from `/super-admin/industries`. Tenants send its `code` as `businessType`. */
export interface Industry {
  id: string;
  /** Normalised upper-case ("nail studio" → NAIL_STUDIO), fixed once created. */
  code: string;
  name: string;
  description: string | null;
  /** The words the tenant app uses, e.g. `{ customer: 'Patient', booking: 'Visit' }`. */
  terminology: Record<string, string>;
  sortOrder: number;
  /** `false` = archived: existing tenants keep it, new tenants can't choose it. */
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  tenantCount: number;
  /** Active feature flags switched on for this industry. */
  modules: { id: string; key: string; name: string }[];
}

export interface IndustryInput {
  code: string;
  name: string;
  description: string | null;
  terminology: Record<string, string>;
  sortOrder: number;
}

/** `terminology` replaces the whole object. */
export type IndustryUpdate = Partial<Omit<IndustryInput, 'code'>>;
