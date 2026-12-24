import { Component, inject, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { formatDateTime } from '../../../../../shared/utils/date-format';
import { BillingSettings, BillingSettingsInput } from '../../../models/billing.model';
import { BillingService } from '../../../services/billing.service';

const NULLABLE = [
  'sacCode',
  'legalName',
  'gstin',
  'pan',
  'addressLine',
  'city',
  'state',
  'pincode',
  'email',
  'phone',
  'invoiceFooter',
] as const;

/** "3, 7 , 1" → [7, 3, 1] (unique, 1–60, at most 5); `null` if anything is off. */
export function parseDays(text: string): number[] | null {
  const parts = text
    .split(/[,\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const days = parts.map(Number);
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 60)) return null;
  const unique = [...new Set(days)].sort((a, b) => b - a);
  return unique.length <= 5 ? unique : null;
}

/** Grace days, reminders, GST and the seller details printed on invoices. */
@Component({
  selector: 'app-billing-settings',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './billing-settings.html',
  styleUrl: '../billing.css',
})
export class BillingSettingsPanel {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly notify = output<{ message: string; error?: boolean }>();
  readonly formatDateTime = formatDateTime;
  readonly canEdit = this.auth.can('BILLING', 'FULL');

  readonly settings = signal<BillingSettings | null>(null);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly form = this.fb.group({
    graceDays: [0, [Validators.required, Validators.min(0), Validators.max(30)]],
    reminderDays: [''],
    remindersEnabled: [true],
    taxEnabled: [false],
    taxRate: [18, [Validators.min(0), Validators.max(28)]],
    sacCode: [''],
    legalName: [''],
    gstin: ['', Validators.pattern(/^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/)],
    pan: ['', Validators.pattern(/^$|^[A-Z]{5}[0-9]{4}[A-Z]$/)],
    addressLine: [''],
    city: [''],
    state: [''],
    pincode: ['', Validators.pattern(/^$|^[1-9][0-9]{5}$/)],
    email: ['', Validators.email],
    phone: [''],
    invoicePrefix: ['', [Validators.required, Validators.maxLength(20)]],
    invoiceFooter: ['', Validators.maxLength(500)],
  });

  constructor() {
    if (!this.canEdit) this.form.disable();
    this.load();
  }

  load(): void {
    this.loadError.set('');
    this.api.settings().subscribe({
      next: (s) => this.apply(s),
      error: (err) => this.loadError.set(apiErrorMessage(err, 'Couldn’t load billing settings.')),
    });
  }

  private apply(s: BillingSettings): void {
    this.settings.set(s);
    this.form.reset({
      graceDays: s.graceDays,
      reminderDays: s.reminderDaysBefore.join(', '),
      remindersEnabled: s.remindersEnabled,
      taxEnabled: s.taxEnabled,
      taxRate: Number(s.taxRate) || 0,
      sacCode: s.sacCode ?? '',
      legalName: s.legalName ?? '',
      gstin: s.gstin ?? '',
      pan: s.pan ?? '',
      addressLine: s.addressLine ?? '',
      city: s.city ?? '',
      state: s.state ?? '',
      pincode: s.pincode ?? '',
      email: s.email ?? '',
      phone: s.phone ?? '',
      invoicePrefix: s.invoicePrefix,
      invoiceFooter: s.invoiceFooter ?? '',
    });
  }

  daysInvalid(): boolean {
    return parseDays(this.form.controls.reminderDays.value) === null;
  }

  /** GST needs the legal name, GSTIN and state. */
  taxMissing(): string[] {
    const v = this.form.getRawValue();
    if (!v.taxEnabled) return [];
    return [
      ['legal name', v.legalName],
      ['GSTIN', v.gstin],
      ['state', v.state],
    ]
      .filter(([, value]) => !value.trim())
      .map(([label]) => label);
  }

  /** Only the fields that differ from what was loaded. */
  changes(): BillingSettingsInput {
    const s = this.settings();
    const v = this.form.getRawValue();
    if (!s) return {};
    const body: BillingSettingsInput = {};
    if (v.graceDays !== s.graceDays) body.graceDays = v.graceDays;
    const days = parseDays(v.reminderDays) ?? [];
    if (days.join(',') !== [...s.reminderDaysBefore].sort((a, b) => b - a).join(','))
      body.reminderDaysBefore = days;
    if (v.remindersEnabled !== s.remindersEnabled) body.remindersEnabled = v.remindersEnabled;
    if (v.taxEnabled !== s.taxEnabled) body.taxEnabled = v.taxEnabled;
    if (v.taxRate !== (Number(s.taxRate) || 0)) body.taxRate = v.taxRate;
    for (const key of NULLABLE) {
      const next = v[key].trim();
      if (next !== (s[key] ?? '')) (body as Record<string, unknown>)[key] = next || null;
    }
    if (v.invoicePrefix.trim() !== s.invoicePrefix) body.invoicePrefix = v.invoicePrefix.trim();
    return body;
  }

  save(): void {
    if (this.saving()) return;
    if (this.form.invalid || this.daysInvalid() || this.taxMissing().length) {
      this.form.markAllAsTouched();
      return;
    }
    const body = this.changes();
    if (!Object.keys(body).length) {
      this.notify.emit({ message: 'Nothing to save' });
      return;
    }
    this.saving.set(true);
    this.fieldErrors.set({});
    this.api.updateSettings(body).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.apply(s);
        this.notify.emit({ message: 'Billing settings saved. They apply to new payments.' });
      },
      error: (err) => {
        this.saving.set(false);
        this.fieldErrors.set(apiFieldErrors(err));
        this.notify.emit({
          message: apiErrorMessage(err, 'Couldn’t save the settings.'),
          error: true,
        });
      },
    });
  }

  reset(): void {
    const s = this.settings();
    if (s) this.apply(s);
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }
}
