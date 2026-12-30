import { Injectable, computed, signal } from '@angular/core';

import { Industry } from '../../models/industry.model';
import { MESSAGING_RANGES, MessagingPeriod, MessagingRange } from '../../models/campaign.model';

const INDIA = 'Asia/Kolkata';

/** Today in India as yyyy-mm-dd (the API counts India days). */
export function indiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: INDIA }).format(now);
}

/** yyyy-mm-dd plus `days` (negative goes back). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Two India days as the API's `from` / `to`: the start of the first and the end of the last. */
export function periodFromDates(from: string, to: string): MessagingPeriod {
  return {
    from: new Date(`${from}T00:00:00.000+05:30`).toISOString(),
    to: new Date(`${to}T23:59:59.999+05:30`).toISOString(),
  };
}

/** "1 Dec – 15 Dec", with the year when it isn't this year. */
export function datesLabel(from: string, to: string, today = indiaToday()): string {
  const year = today.slice(0, 4);
  const format = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      ...(d.slice(0, 4) !== year ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
  return from === to ? format(from) : `${format(from)} – ${format(to)}`;
}

/**
 * The period and business type shared by the header, its cards and the report tabs
 * (Tenant health puts them in its own filter bar). Provided by the Messaging page.
 */
@Injectable()
export class MessagingFilters {
  readonly ranges = MESSAGING_RANGES;
  readonly today = indiaToday();

  /** The period select: a preset, or custom dates. */
  readonly range = signal<MessagingRange | 'custom'>('today');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  /** What the API is sent; custom dates apply only once both are valid. */
  readonly period = signal<MessagingPeriod>({ range: 'today' });

  readonly industry = signal('');
  readonly industries = signal<Industry[]>([]);

  setRange(value: string): void {
    if (value === 'custom') {
      this.range.set('custom');
      // Start from the last 7 days, which the user can then change.
      if (!this.fromDate() || !this.toDate()) {
        this.fromDate.set(addDays(this.today, -6));
        this.toDate.set(this.today);
      }
      this.applyDates();
      return;
    }
    this.range.set(value as MessagingRange);
    this.period.set({ range: value as MessagingRange });
  }

  setDates(from: string, to: string): void {
    this.fromDate.set(from);
    this.toDate.set(to);
    this.applyDates();
  }

  setIndustry(value: string): void {
    this.industry.set(value);
  }

  /** The dates entered are usable: both set, in order, and not in the future. */
  readonly datesValid = computed(() => {
    const from = this.fromDate();
    const to = this.toDate();
    return !!from && !!to && from <= to && to <= this.today;
  });

  private applyDates(): void {
    if (this.datesValid()) this.period.set(periodFromDates(this.fromDate(), this.toDate()));
  }

  /** "Today", "Last 7 days" or "1 Dec – 15 Dec". */
  readonly label = computed(() => {
    const range = this.range();
    if (range === 'custom') {
      return this.datesValid()
        ? datesLabel(this.fromDate(), this.toDate(), this.today)
        : 'Custom dates';
    }
    return MESSAGING_RANGES.find((r) => r.value === range)?.label ?? '';
  });
}
