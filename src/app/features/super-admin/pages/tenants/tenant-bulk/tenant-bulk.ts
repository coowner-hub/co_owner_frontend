import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, catchError, from, map, mergeMap, of, tap, toArray } from 'rxjs';

import { apiErrorMessage } from '../../../../../shared/utils/api-error';
import { TenantRow } from '../../../models/tenant.model';
import { OnboardingService } from '../../../services/onboarding.service';
import { TenantsService } from '../../../services/tenants.service';

export type BulkAction = 'suspend' | 'activate' | 'delete' | 'nudge';

/** How many requests run at once. */
const CONCURRENCY = 3;

export interface BulkResult {
  action: BulkAction;
  /** Ids the action succeeded for. */
  done: string[];
  failed: { id: string; name: string; message: string }[];
}

/** The name the API checks a delete against (`confirmBusinessName`). */
export function businessName(row: TenantRow): string {
  return (row.businessName || row.name || '').trim();
}

/** Which of the selected tenants the action applies to. */
export function applicable(action: BulkAction, rows: TenantRow[]): TenantRow[] {
  if (action === 'suspend') return rows.filter((r) => r.status === 'ACTIVE');
  if (action === 'activate') return rows.filter((r) => r.status !== 'ACTIVE');
  return rows;
}

const COPY: Record<
  BulkAction,
  { title: string; verb: string; going: string; minReason: number; danger: boolean }
> = {
  suspend: { title: 'Suspend', verb: 'Suspend', going: 'Suspending', minReason: 5, danger: true },
  activate: {
    title: 'Reactivate',
    verb: 'Reactivate',
    going: 'Reactivating',
    minReason: 5,
    danger: false,
  },
  delete: { title: 'Delete', verb: 'Delete', going: 'Deleting', minReason: 10, danger: true },
  nudge: { title: 'Nudge', verb: 'Send nudge', going: 'Sending', minReason: 0, danger: false },
};

/**
 * Runs one action on several tenants. The API has no bulk endpoints, so it calls the
 * per-tenant endpoint for each (a few at a time) and reports what failed.
 */
@Component({
  selector: 'app-tenant-bulk',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './tenant-bulk.html',
  styleUrl: './tenant-bulk.css',
})
export class TenantBulk {
  private readonly tenantsApi = inject(TenantsService);
  private readonly onboardingApi = inject(OnboardingService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly action = input.required<BulkAction>();
  readonly rows = input.required<TenantRow[]>();
  readonly closed = output<void>();
  readonly finished = output<BulkResult>();

  readonly copy = computed(() => COPY[this.action()]);
  readonly targets = computed(() => applicable(this.action(), this.rows()));
  readonly skipped = computed(() => this.rows().length - this.targets().length);

  readonly form = this.fb.group({
    reason: ['', Validators.maxLength(500)],
    confirm: [''],
    note: ['', Validators.maxLength(500)],
  });

  readonly running = signal(false);
  readonly progress = signal(0);
  readonly result = signal<BulkResult | null>(null);

  reasonInvalid(): boolean {
    const min = this.copy().minReason;
    return min > 0 && this.form.controls.reason.value.trim().length < min;
  }

  /** Deleting needs the word DELETE typed out. */
  confirmInvalid(): boolean {
    return this.action() === 'delete' && this.form.controls.confirm.value.trim() !== 'DELETE';
  }

  run(): void {
    if (this.running() || !this.targets().length) return;
    if (this.reasonInvalid() || this.confirmInvalid()) {
      this.form.markAllAsTouched();
      return;
    }
    const action = this.action();
    const reason = this.form.controls.reason.value.trim();
    const note = this.form.controls.note.value.trim();
    this.running.set(true);
    this.progress.set(0);

    from(this.targets())
      .pipe(
        mergeMap(
          (row) =>
            this.call(action, row, reason, note).pipe(
              map(() => ({ row, error: null as string | null })),
              catchError((err) => of({ row, error: apiErrorMessage(err, 'Failed') })),
              tap(() => this.progress.update((n) => n + 1)),
            ),
          CONCURRENCY,
        ),
        toArray(),
      )
      .subscribe((outcomes) => {
        const result: BulkResult = {
          action,
          done: outcomes.filter((o) => !o.error).map((o) => o.row.id),
          failed: outcomes
            .filter((o) => o.error)
            .map((o) => ({ id: o.row.id, name: businessName(o.row), message: o.error! })),
        };
        this.running.set(false);
        this.result.set(result);
        this.finished.emit(result);
      });
  }

  private call(
    action: BulkAction,
    row: TenantRow,
    reason: string,
    note: string,
  ): Observable<unknown> {
    switch (action) {
      case 'suspend':
        return this.tenantsApi.suspend(row.id, reason);
      case 'activate':
        return this.tenantsApi.activate(row.id, reason);
      case 'delete':
        return this.tenantsApi.remove(row.id, businessName(row), reason);
      case 'nudge':
        return this.onboardingApi.nudge(row.id, note ? { note } : {});
    }
  }

  close(): void {
    if (!this.running()) this.closed.emit();
  }
}
