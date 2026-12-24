import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Industry, IndustryInput, IndustryUpdate } from '../models/industry.model';

/** Industry packs (`/super-admin/industries`). */
@Injectable({ providedIn: 'root' })
export class IndustriesService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/industries';

  list(includeArchived = false): Observable<Industry[]> {
    return this.api.get<Industry[]>(this.base, { includeArchived: includeArchived || undefined });
  }

  get(industryId: string): Observable<Industry> {
    return this.api.get<Industry>(this.path(industryId));
  }

  create(body: IndustryInput): Observable<Industry> {
    return this.api.post<Industry>(this.base, body);
  }

  /** `terminology` replaces the whole object. */
  update(industryId: string, body: IndustryUpdate): Observable<Industry> {
    return this.api.patch<Industry>(this.path(industryId), body);
  }

  archive(industryId: string): Observable<Industry> {
    return this.api.patch<Industry>(`${this.path(industryId)}/archive`);
  }

  restore(industryId: string): Observable<Industry> {
    return this.api.patch<Industry>(`${this.path(industryId)}/restore`);
  }

  private path(industryId: string): string {
    return `${this.base}/${encodeURIComponent(industryId)}`;
  }
}
