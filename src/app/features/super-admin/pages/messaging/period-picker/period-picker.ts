import { Component, inject } from '@angular/core';

import { MessagingFilters } from '../messaging-filters';

/** Period select (Today … Last 30 days, Custom dates) with from/to dates for custom. */
@Component({
  selector: 'app-period-picker',
  standalone: true,
  template: `
    <select
      class="select select-sm"
      aria-label="Period"
      [class.filter-on]="f.range() === 'custom'"
      (change)="f.setRange($any($event.target).value)"
    >
      @for (r of f.ranges; track r.value) {
        <option [value]="r.value" [selected]="r.value === f.range()">{{ r.label }}</option>
      }
      <option value="custom" [selected]="f.range() === 'custom'">Custom dates</option>
    </select>
    @if (f.range() === 'custom') {
      <span class="dates" [class.invalid]="!f.datesValid()">
        <input
          type="date"
          class="input"
          aria-label="From date"
          [value]="f.fromDate()"
          [max]="f.toDate() || f.today"
          (change)="f.setDates($any($event.target).value, f.toDate())"
        />
        <span class="muted">to</span>
        <input
          type="date"
          class="input"
          aria-label="To date"
          [value]="f.toDate()"
          [min]="f.fromDate()"
          [max]="f.today"
          (change)="f.setDates(f.fromDate(), $any($event.target).value)"
        />
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .dates {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .dates .input {
      width: auto;
      height: 32px;
      padding: 0 8px;
      font-size: var(--fs-sm);
    }
    .dates.invalid .input {
      border-color: var(--color-danger);
    }
  `,
})
export class PeriodPicker {
  readonly f = inject(MessagingFilters);
}
