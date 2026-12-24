import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page } from '../../../core/models/api.model';
import { ApiService } from '../../../core/services/api.service';
import {
  MessageLog,
  MessageLogQuery,
  MessageTemplate,
  MessagingSettings,
  MessagingSettingsUpdate,
  MessagingSummary,
  MessagingTenant,
  PurposeInfo,
  TemplateCategory,
  TemplateInput,
  TemplateStatus,
  TemplateUpdate,
  TestMessageRequest,
} from '../models/messaging.model';
import {
  readMessagingSummary,
  readMessagingTenant,
  readPurposes,
  readSettings,
} from '../utils/messaging-read';

export interface DateRange {
  from?: string;
  to?: string;
  adminId?: string;
}

/**
 * WhatsApp messaging (`/super-admin/messaging`): delivery figures, the message log,
 * templates and settings. Viewing needs `MESSAGING` ≥ `VIEW`; templates `EDIT`; settings
 * and deleting templates `FULL`.
 */
@Injectable({ providedIn: 'root' })
export class MessagingService {
  private readonly api = inject(ApiService);
  private readonly base = '/super-admin/messaging';

  /** Defaults to the last 30 days. */
  summary(range: DateRange = {}): Observable<MessagingSummary> {
    return this.api
      .get<unknown>(`${this.base}/summary`, { ...range })
      .pipe(map(readMessagingSummary));
  }

  /** Delivery per tenant, worst first. */
  tenants(
    query: DateRange & { page?: number; limit?: number } = {},
  ): Observable<Page<MessagingTenant>> {
    return this.api
      .getPage<unknown>(`${this.base}/tenants`, { ...query })
      .pipe(map((page) => ({ ...page, data: page.data.map(readMessagingTenant) })));
  }

  logs(query: MessageLogQuery = {}): Observable<Page<MessageLog>> {
    return this.api.getPage<MessageLog>(`${this.base}/logs`, { ...query });
  }

  settings(): Observable<MessagingSettings> {
    return this.api.get<unknown>(`${this.base}/settings`).pipe(map(readSettings));
  }

  updateSettings(body: MessagingSettingsUpdate): Observable<MessagingSettings> {
    return this.api.put<unknown>(`${this.base}/settings`, body).pipe(map(readSettings));
  }

  /** System messages and the variables each one's template must use. */
  purposes(): Observable<PurposeInfo[]> {
    return this.api.get<unknown>(`${this.base}/purposes`).pipe(map(readPurposes));
  }

  // ---------- Templates ----------

  templates(
    query: { status?: TemplateStatus | ''; category?: TemplateCategory | ''; search?: string } = {},
  ): Observable<MessageTemplate[]> {
    return this.api.get<MessageTemplate[]>(`${this.base}/templates`, { ...query });
  }

  template(templateId: string): Observable<MessageTemplate> {
    return this.api.get<MessageTemplate>(this.templatePath(templateId));
  }

  /** Created as a draft; submit it to Meta afterwards. */
  createTemplate(body: TemplateInput): Observable<MessageTemplate> {
    return this.api.post<MessageTemplate>(`${this.base}/templates`, body);
  }

  /** Content changes only while DRAFT or REJECTED; `purpose` can always change. */
  updateTemplate(templateId: string, body: TemplateUpdate): Observable<MessageTemplate> {
    return this.api.patch<MessageTemplate>(this.templatePath(templateId), body);
  }

  /** A template already used for messages is only disabled. */
  deleteTemplate(templateId: string): Observable<unknown> {
    return this.api.delete<unknown>(this.templatePath(templateId));
  }

  submitTemplate(templateId: string): Observable<MessageTemplate> {
    return this.api.post<MessageTemplate>(`${this.templatePath(templateId)}/submit`);
  }

  /** Pulls review states from Meta. */
  syncTemplates(): Observable<unknown> {
    return this.api.post<unknown>(`${this.base}/templates/sync`);
  }

  /** Works even while WhatsApp sending is switched off. */
  sendTest(body: TestMessageRequest): Observable<unknown> {
    return this.api.post<unknown>(`${this.base}/test`, body);
  }

  private templatePath(templateId: string): string {
    return `${this.base}/templates/${encodeURIComponent(templateId)}`;
  }
}
