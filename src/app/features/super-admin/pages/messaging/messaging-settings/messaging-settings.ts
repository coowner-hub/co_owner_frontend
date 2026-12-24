import { Component, inject, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AuthService } from '../../../../../core/services/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../../../../shared/utils/api-error';
import { MessagingSettings } from '../../../models/messaging.model';
import { MessagingService } from '../../../services/messaging.service';

const RATE = [Validators.min(0), Validators.max(100)];

/** WhatsApp master switch, default country code and per-conversation rates for cost estimates. */
@Component({
  selector: 'app-messaging-settings',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './messaging-settings.html',
  styleUrl: '../messaging-templates/messaging-templates.css',
})
export class MessagingSettingsPanel {
  private readonly api = inject(MessagingService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly notify = output<{ message: string; error?: boolean }>();

  /** Changing settings needs FULL. */
  readonly canEdit = this.auth.can('MESSAGING', 'FULL');

  readonly settings = signal<MessagingSettings | null>(null);
  readonly loadError = signal('');
  readonly errors = signal<Record<string, string>>({});
  readonly saving = signal(false);

  readonly form = this.fb.group({
    whatsappEnabled: [false],
    defaultCountryCode: ['91', [Validators.required, Validators.pattern(/^\+?\d{1,4}$/)]],
    marketingRate: [0, RATE],
    utilityRate: [0, RATE],
    authenticationRate: [0, RATE],
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loadError.set('');
    this.api.settings().subscribe({
      next: (s) => this.apply(s),
      error: (err) => this.loadError.set(apiErrorMessage(err, 'Couldn’t load messaging settings.')),
    });
  }

  private apply(s: MessagingSettings): void {
    this.settings.set(s);
    this.form.reset({
      whatsappEnabled: s.whatsappEnabled,
      defaultCountryCode: s.defaultCountryCode,
      marketingRate: s.marketingRate ?? 0,
      utilityRate: s.utilityRate ?? 0,
      authenticationRate: s.authenticationRate ?? 0,
    });
    if (this.canEdit) this.form.enable();
    else this.form.disable();
    // Can't switch WhatsApp on without the server's Meta keys (the API answers 400).
    if (!s.whatsappConfigured && !s.whatsappEnabled) this.form.controls.whatsappEnabled.disable();
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.errors.set({});
    this.api
      .updateSettings({
        whatsappEnabled: v.whatsappEnabled,
        defaultCountryCode: v.defaultCountryCode.replace('+', ''),
        marketingRate: Number(v.marketingRate),
        utilityRate: Number(v.utilityRate),
        authenticationRate: Number(v.authenticationRate),
      })
      .subscribe({
        next: (s) => {
          this.saving.set(false);
          this.apply(s);
          this.notify.emit({ message: 'Messaging settings saved' });
        },
        error: (err) => {
          this.saving.set(false);
          this.errors.set({
            ...apiFieldErrors(err),
            form: apiErrorMessage(err, 'Couldn’t save the settings.'),
          });
        },
      });
  }
}
