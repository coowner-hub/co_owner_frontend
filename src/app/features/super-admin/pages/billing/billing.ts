import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { AuthService } from '../../../../core/services/auth.service';
import { BillingAutopay } from './billing-autopay/billing-autopay';
import { BillingCollections } from './billing-collections/billing-collections';
import { BillingInvoices } from './billing-invoices/billing-invoices';
import { BillingPayments } from './billing-payments/billing-payments';
import { BillingReminders } from './billing-reminders/billing-reminders';
import { BillingSettingsPanel } from './billing-settings/billing-settings';

export type BillingTab =
  'collections' | 'payments' | 'verify' | 'invoices' | 'autopay' | 'reminders' | 'settings';

const TABS: { key: BillingTab; label: string }[] = [
  { key: 'collections', label: 'Collections' },
  { key: 'payments', label: 'Payments' },
  { key: 'verify', label: 'To verify' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'autopay', label: 'Autopay' },
  { key: 'reminders', label: 'Reminders' },
  { key: 'settings', label: 'Settings' },
];

/** Collections, payments, verification, invoices, autopay, reminders and billing settings. */
@Component({
  selector: 'app-super-admin-billing',
  standalone: true,
  imports: [
    BillingCollections,
    BillingPayments,
    BillingInvoices,
    BillingAutopay,
    BillingReminders,
    BillingSettingsPanel,
  ],
  templateUrl: './billing.html',
  styleUrl: './billing.css',
})
export class Billing {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tabs = TABS;
  readonly canView = this.auth.can('BILLING', 'VIEW');

  readonly tab = signal<BillingTab>(this.initialTab());
  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.toastTimer));
  }

  private initialTab(): BillingTab {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (TABS.some((t) => t.key === tab)) return tab as BillingTab;
    // A link to one payment opens the payments tab.
    return this.route.snapshot.queryParamMap.get('payment') ? 'payments' : 'collections';
  }

  setTab(tab: BillingTab): void {
    this.tab.set(tab);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'collections' ? null : tab, payment: null, invoice: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  showToast(event: { message: string; error?: boolean }): void {
    clearTimeout(this.toastTimer);
    this.toast.set(event.message);
    this.toastError.set(!!event.error);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3500);
  }
}
