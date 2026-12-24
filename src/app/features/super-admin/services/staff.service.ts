import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../../core/services/api.service';
import { Page } from '../../../core/models/api.model';
import {
  CreateStaffRequest,
  RolePermissions,
  StaffListQuery,
  StaffMember,
  UpdateStaffRequest,
} from '../models/staff.model';

/** Platform staff and roles (`/super-admin/staff`). */
@Injectable({ providedIn: 'root' })
export class StaffService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/staff';

  list(query: StaffListQuery = {}): Observable<Page<StaffMember>> {
    return this.api.getPage<StaffMember>(this.base, { ...query });
  }

  get(staffId: string): Observable<StaffMember> {
    return this.api.get<StaffMember>(`${this.base}/${encodeURIComponent(staffId)}`);
  }

  roles(): Observable<RolePermissions> {
    return this.api.get<RolePermissions>(`${this.base}/roles`);
  }

  /** The new member must change `initialPassword` on first sign-in. */
  create(body: CreateStaffRequest): Observable<StaffMember> {
    return this.api.post<StaffMember>(this.base, body);
  }

  update(staffId: string, body: UpdateStaffRequest): Observable<StaffMember> {
    return this.api.patch<StaffMember>(`${this.base}/${encodeURIComponent(staffId)}`, body);
  }

  /** Also signs them out of every device. */
  suspend(staffId: string, reason: string): Observable<StaffMember> {
    return this.api.patch<StaffMember>(`${this.base}/${encodeURIComponent(staffId)}/suspend`, {
      reason,
    });
  }

  activate(staffId: string, reason: string): Observable<StaffMember> {
    return this.api.patch<StaffMember>(`${this.base}/${encodeURIComponent(staffId)}/activate`, {
      reason,
    });
  }
}
