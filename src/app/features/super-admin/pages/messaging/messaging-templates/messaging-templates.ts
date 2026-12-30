import { Component, computed, inject, output, signal } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import {
  MESSAGE_PURPOSES,
  MESSAGE_PURPOSE_LABELS,
  MessagePurpose,
  MessageTemplate,
  PurposeInfo,
  TEMPLATE_CATEGORIES,
  TEMPLATE_CATEGORY_LABELS,
  TEMPLATE_STATUSES,
  TEMPLATE_STATUS_LABELS,
  TemplateCategory,
  TemplateStatus,
} from '../../../models/messaging.model';
import { MessagingService } from '../../../services/messaging.service';
import { WaMessage } from '../wa-message/wa-message';

/** The highest {{n}} placeholder in the text: "Hi {{1}}, pay {{2}}" → 2. */
export function placeholderCount(...texts: (string | null | undefined)[]): number {
  let max = 0;
  for (const text of texts) {
    for (const match of (text ?? '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return max;
}

/** Fills {{n}} with the given values, for the preview. */
export function fillPlaceholders(text: string, values: string[]): string {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n) => values[Number(n) - 1] || whole);
}

type Editing = { mode: 'create' } | { mode: 'edit'; template: MessageTemplate };

/** WhatsApp templates: drafts, Meta review, test sends. */
@Component({
  selector: 'app-messaging-templates',
  standalone: true,
  imports: [ReactiveFormsModule, WaMessage],
  templateUrl: './messaging-templates.html',
  styleUrl: './messaging-templates.css',
})
export class MessagingTemplates {
  private readonly api = inject(MessagingService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly notify = output<{ message: string; error?: boolean }>();

  readonly statuses = TEMPLATE_STATUSES;
  readonly statusLabels = TEMPLATE_STATUS_LABELS;
  readonly categories = TEMPLATE_CATEGORIES;
  readonly categoryLabels = TEMPLATE_CATEGORY_LABELS;
  readonly purposes = MESSAGE_PURPOSES;
  readonly purposeLabels = MESSAGE_PURPOSE_LABELS;
  readonly formatDateTime = formatDateTime;

  readonly canEdit = this.auth.can('MESSAGING', 'EDIT');
  readonly canDelete = this.auth.can('MESSAGING', 'FULL');

  readonly templates = signal<MessageTemplate[] | null>(null);
  readonly loadError = signal('');
  readonly status = signal<TemplateStatus | ''>('');
  readonly category = signal<TemplateCategory | ''>('');
  readonly search = signal('');
  readonly busyId = signal<string | null>(null);
  readonly purposeInfo = signal<PurposeInfo[]>([]);
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
    this.api.purposes().subscribe({ next: (p) => this.purposeInfo.set(p), error: () => undefined });
  }

  load(): void {
    this.loadError.set('');
    this.api
      .templates({ status: this.status(), category: this.category(), search: this.search().trim() })
      .subscribe({
        next: (list) => this.templates.set(list),
        error: (err) => this.loadError.set(apiErrorMessage(err, 'Couldn’t load templates.')),
      });
  }

  setFilter(kind: 'status' | 'category' | 'search', value: string): void {
    if (kind === 'status') this.status.set(value as TemplateStatus | '');
    if (kind === 'category') this.category.set(value as TemplateCategory | '');
    if (kind === 'search') {
      this.search.set(value);
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.load(), 300);
      return;
    }
    this.load();
  }

  /** Purposes that already have a template (one template per purpose). */
  readonly usedPurposes = computed(
    () => new Set((this.templates() ?? []).map((t) => t.purpose).filter(Boolean) as string[]),
  );

  statusTone(status?: TemplateStatus): string {
    return {
      DRAFT: 'neutral',
      PENDING: 'warning',
      APPROVED: 'success',
      REJECTED: 'danger',
      PAUSED: 'warning',
      DISABLED: 'neutral',
    }[status ?? 'DRAFT'];
  }

  /** "{{n}}" for display (kept out of the template so Angular doesn't read it as interpolation). */
  ph(n: number): string {
    return '{' + '{' + n + '}' + '}';
  }

  variableCount(t: MessageTemplate): number {
    return placeholderCount(t.headerText, t.bodyText);
  }

  canChangeContent(t: MessageTemplate): boolean {
    return t.status === 'DRAFT' || t.status === 'REJECTED';
  }

  // ---------- Row actions ----------

  sync(): void {
    this.busyId.set('sync');
    this.api.syncTemplates().subscribe({
      next: () => {
        this.busyId.set(null);
        this.notify.emit({ message: 'Review states pulled from Meta' });
        this.load();
      },
      error: (err) => {
        this.busyId.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t sync with Meta.'),
          error: true,
        });
      },
    });
  }

  submit(t: MessageTemplate): void {
    this.busyId.set(t.id);
    this.api.submitTemplate(t.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.notify.emit({ message: `${t.name} sent to Meta for review` });
        this.load();
      },
      error: (err) => {
        this.busyId.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Meta didn’t accept the template.'),
          error: true,
        });
      },
    });
  }

  readonly confirmDelete = signal<MessageTemplate | null>(null);

  remove(t: MessageTemplate): void {
    this.busyId.set(t.id);
    this.api.deleteTemplate(t.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.confirmDelete.set(null);
        this.notify.emit({ message: `${t.name} deleted (or disabled if it was already used)` });
        this.load();
      },
      error: (err) => {
        this.busyId.set(null);
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t delete the template.'),
          error: true,
        });
      },
    });
  }

  // ---------- Editor ----------

  readonly editing = signal<Editing | null>(null);
  readonly formErrors = signal<Record<string, string>>({});
  readonly saving = signal(false);

  readonly form = this.fb.group({
    name: [
      '',
      [Validators.required, Validators.pattern(/^[a-z0-9_]+$/), Validators.maxLength(512)],
    ],
    language: ['en', Validators.required],
    category: ['UTILITY' as TemplateCategory],
    purpose: ['' as MessagePurpose | ''],
    headerText: ['', Validators.maxLength(60)],
    bodyText: ['', [Validators.required, Validators.maxLength(1024)]],
    footerText: ['', Validators.maxLength(60)],
    examples: new FormArray<FormControl<string>>([]),
  });

  /** What the editor's phone preview shows, refreshed as the form changes. */
  readonly preview = signal<{ header: string; body: string; footer: string; values: string[] }>({
    header: '',
    body: '',
    footer: '',
    values: [],
  });
  readonly requiredVariables = signal<string[]>([]);

  openCreate(): void {
    this.form.reset({ language: 'en', category: 'UTILITY', purpose: '' });
    this.form.controls.name.enable();
    this.form.controls.language.enable();
    this.setExamples([]);
    this.formErrors.set({});
    this.editing.set({ mode: 'create' });
    this.refreshPreview();
  }

  /** Fill the editor from the list row, then from `GET /templates/{id}` (the latest copy). */
  openEdit(t: MessageTemplate): void {
    this.fillEditor(t);
    this.api.template(t.id).subscribe({
      next: (fresh) => {
        const open = this.editing();
        // Only if the same template is still open and nothing has been typed yet.
        if (open?.mode === 'edit' && open.template.id === t.id && this.form.pristine) {
          this.fillEditor({ ...t, ...fresh });
        }
      },
      // The list row is good enough to edit from.
      error: () => undefined,
    });
  }

  private fillEditor(t: MessageTemplate): void {
    this.form.reset({
      name: t.name,
      language: t.language ?? 'en',
      category: t.category ?? 'UTILITY',
      purpose: t.purpose ?? '',
      headerText: t.headerText ?? '',
      bodyText: t.bodyText ?? '',
      footerText: t.footerText ?? '',
    });
    this.form.controls.name.disable();
    this.form.controls.language.disable();
    this.setExamples(t.exampleValues ?? []);
    this.formErrors.set({});
    this.editing.set({ mode: 'edit', template: t });
    this.refreshPreview();
  }

  close(): void {
    this.editing.set(null);
  }

  private setExamples(values: string[]): void {
    const array = this.form.controls.examples;
    array.clear();
    for (const v of values) array.push(this.fb.control(v, Validators.maxLength(200)));
  }

  /** Keep one example field per {{n}} placeholder, and show the purpose's variables. */
  refreshPreview(): void {
    const v = this.form.getRawValue();
    const count = placeholderCount(v.headerText, v.bodyText);
    const array = this.form.controls.examples;
    while (array.length < count) array.push(this.fb.control('', Validators.maxLength(200)));
    while (array.length > count) array.removeAt(array.length - 1);
    this.preview.set({
      header: v.headerText,
      body: v.bodyText,
      footer: v.footerText,
      values: array.getRawValue(),
    });
    const info = this.purposeInfo().find((p) => p.purpose === v.purpose);
    this.requiredVariables.set(info?.variables ?? []);
  }

  /** A content change on an approved/pending template isn't allowed; only the purpose may change. */
  readonly contentLocked = computed(() => {
    const e = this.editing();
    return e?.mode === 'edit' && !this.canChangeContent(e.template);
  });

  save(): void {
    const e = this.editing();
    if (!e) return;
    if (this.form.invalid && !this.contentLocked()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const purpose = (v.purpose || null) as MessagePurpose | null;
    const content = {
      category: v.category,
      purpose,
      headerText: v.headerText.trim() || null,
      bodyText: v.bodyText.trim(),
      footerText: v.footerText.trim() || null,
      exampleValues: v.examples.map((x) => x.trim()),
    };
    const request =
      e.mode === 'create'
        ? this.api.createTemplate({ name: v.name.trim(), language: v.language.trim(), ...content })
        : this.api.updateTemplate(e.template.id, this.contentLocked() ? { purpose } : content);
    this.saving.set(true);
    this.formErrors.set({});
    request.subscribe({
      next: (t) => {
        this.saving.set(false);
        this.editing.set(null);
        this.notify.emit({
          message:
            e.mode === 'create'
              ? `${t?.name ?? 'Template'} saved as a draft. Submit it to Meta when it’s ready.`
              : `${t?.name ?? 'Template'} updated`,
        });
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.formErrors.set({
          ...apiFieldErrors(err),
          form: apiErrorMessage(err, 'Couldn’t save the template.'),
        });
      },
    });
  }

  showError(field: string): boolean {
    const control = this.form.get(field);
    return !!control && control.invalid && control.touched;
  }

  // ---------- Test send ----------

  readonly testing = signal<MessageTemplate | null>(null);
  readonly testError = signal('');
  readonly testForm = this.fb.group({
    to: ['', [Validators.required, Validators.pattern(/^\+?\d{8,15}$/)]],
    variables: new FormArray<FormControl<string>>([]),
  });

  openTest(t: MessageTemplate): void {
    const count = placeholderCount(t.headerText, t.bodyText);
    this.testForm.reset();
    const array = this.testForm.controls.variables;
    array.clear();
    for (let i = 0; i < count; i++) {
      array.push(this.fb.control(t.exampleValues?.[i] ?? '', Validators.maxLength(500)));
    }
    this.testError.set('');
    this.refreshTestValues();
    this.testing.set(t);
  }

  /** The test drawer's preview fills the variables as they are typed. */
  readonly testValues = signal<string[]>([]);

  refreshTestValues(): void {
    this.testValues.set(this.testForm.controls.variables.getRawValue());
  }

  sendTest(): void {
    const t = this.testing();
    if (!t) return;
    if (this.testForm.invalid) {
      this.testForm.markAllAsTouched();
      return;
    }
    const v = this.testForm.getRawValue();
    this.saving.set(true);
    this.testError.set('');
    this.api
      .sendTest({ templateId: t.id, to: v.to.replace(/\s/g, ''), variables: v.variables })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.testing.set(null);
          this.notify.emit({ message: `Test message sent to ${v.to}` });
        },
        error: (err) => {
          this.saving.set(false);
          this.testError.set(apiErrorMessage(err, 'WhatsApp didn’t accept the test message.'));
        },
      });
  }
}
