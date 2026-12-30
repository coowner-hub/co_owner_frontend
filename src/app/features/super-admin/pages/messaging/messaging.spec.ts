import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { META } from '../tenants/tenant-fixtures';
import {
  readCampaignRow,
  readCostTotals,
  readHealthDetail,
  readOverview,
} from '../../utils/campaign-read';
import { rate, readSystemStatus } from '../../utils/messaging-read';
import { submittedLabel } from './campaign-queue/campaign-queue';
import { Messaging } from './messaging';
import { datesLabel, periodFromDates } from './messaging-filters';
import { fillPlaceholders, placeholderCount } from './messaging-templates/messaging-templates';

const api = environment.apiUrl;
const base = `${api}/super-admin/messaging`;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

const OVERVIEW = {
  sent: { count: 12480, changePercent: 8 },
  delivered: { count: 12205, rate: 97.8, target: 97 },
  failed: { count: 150, rate: 1.2, byReason: [{}, {}, {}] },
  waitingForApproval: { count: 6, passedAllChecks: 4 },
};

const CAMPAIGN = {
  id: 'cmp_1',
  name: 'We miss you',
  status: 'PENDING_REVIEW',
  tenant: { id: 'adm_1', businessName: 'Glow Salon' },
  quality: 'GREEN',
  audience: { label: 'Inactive 30 days' },
  recipientCount: 31,
  submittedAt: new Date().toISOString(),
  checks: [
    { key: 'OPTED_IN', label: 'Customers have opted in', passed: true },
    { key: 'OPT_OUT', label: 'Opt-out line included', passed: true },
  ],
};

describe('Messaging', () => {
  let http: HttpTestingController;

  async function setup(can: (area: string, level?: string) => boolean = () => true, tab?: string) {
    TestBed.configureTestingModule({
      imports: [Messaging],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
      ],
    });
    if (tab) {
      const { ActivatedRoute, convertToParamMap } = await import('@angular/router');
      TestBed.overrideProvider(ActivatedRoute, {
        useValue: { snapshot: { queryParamMap: convertToParamMap({ tab }) } },
      });
    }
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Messaging);
    fixture.detectChanges();
    await fixture.whenStable();
    if (can('MESSAGING')) {
      http.expectOne(`${api}/super-admin/industries?includeArchived=true`).flush(ok([]));
    }
    return fixture;
  }

  function flushOverview(data: unknown = OVERVIEW) {
    for (const req of http.match((r) => r.url === `${base}/overview`)) req.flush(ok(data));
  }

  afterEach(() => {
    http?.match(`${api}/health`).forEach((r) => r.flush(ok({ status: 'ok' })));
    http?.verify();
  });

  it('opens on Needs review with the header cards, the queue and the approve-all button', async () => {
    const fixture = await setup();
    const overview = http.expectOne((r) => r.url === `${base}/overview`);
    expect(overview.request.params.get('range')).toBe('today');
    overview.flush(ok(OVERVIEW));
    const queue = http.expectOne((r) => r.url === `${base}/campaigns`);
    expect(queue.request.params.get('status')).toBeNull();
    queue.flush(ok([CAMPAIGN], { ...META, needsReview: 6, passedAllChecks: 4 }));
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('12,480');
    expect(text).toContain('+8% vs previous period');
    expect(text).toContain('97.8%');
    expect(text).toContain('Target 97%');
    expect(text).toContain('150 messages, 3 reasons');
    expect(text).toContain('4 passed all checks');
    expect(text).toContain('We miss you');
    expect(text).toContain('Glow Salon');
    expect(text).toContain('Inactive 30 days');
    expect(text).toContain('All passed');
    expect(text).toContain('Approve 4 that passed all checks');
    expect(fixture.nativeElement.querySelector('.tab-badge')?.textContent.trim()).toBe('6');
  });

  it('approves every campaign that passed, then reloads the queue and the cards', async () => {
    const fixture = await setup();
    flushOverview();
    http
      .expectOne((r) => r.url === `${base}/campaigns`)
      .flush(ok([CAMPAIGN], { ...META, needsReview: 6, passedAllChecks: 4 }));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Approve 4'))!.click();
    await fixture.whenStable();
    [...el.querySelectorAll('.confirm button')]
      .find((b) => b.textContent?.includes('Approve all'))!
      .dispatchEvent(new Event('click'));

    const approve = http.expectOne(`${base}/campaigns/approve-passed`);
    expect(approve.request.method).toBe('POST');
    expect(approve.request.body).toEqual({});
    approve.flush(ok({ approved: 4, skipped: [] }));
    http
      .expectOne((r) => r.url === `${base}/campaigns`)
      .flush(ok([], { ...META, needsReview: 2, passedAllChecks: 0 }));
    flushOverview();
    await fixture.whenStable();
    expect(el.textContent).toContain('4 campaigns approved.');
  });

  it('sends the period and industry from the header to the cards', async () => {
    const fixture = await setup();
    flushOverview();
    http.expectOne((r) => r.url === `${base}/campaigns`).flush(ok([], META));
    fixture.componentInstance.setRange('7d');
    await fixture.whenStable();
    expect(http.expectOne((r) => r.url === `${base}/overview`).request.params.get('range')).toBe(
      '7d',
    );
  });

  it('sends custom dates as from / to India days instead of a range', async () => {
    const fixture = await setup();
    flushOverview();
    http.expectOne((r) => r.url === `${base}/campaigns`).flush(ok([], META));
    const filters = fixture.componentInstance.filters;
    filters.setRange('custom');
    filters.setDates('2026-12-01', '2026-12-15');
    await fixture.whenStable();
    const req = http.match((r) => r.url === `${base}/overview`).pop()!;
    expect(req.request.params.get('range')).toBeNull();
    expect(req.request.params.get('from')).toBe('2026-11-30T18:30:00.000Z');
    expect(req.request.params.get('to')).toBe('2026-12-15T18:29:59.999Z');
    flushOverview();
    expect(fixture.componentInstance.sentLabel()).toBe('Sent · 1 Dec – 15 Dec');
  });

  it('filters tenant health by business type and sort from its own bar', async () => {
    const fixture = await setup(() => true, 'health');
    flushOverview();
    http.expectOne((r) => r.url === `${base}/tenant-health`).flush(ok([], META));
    const el = fixture.nativeElement as HTMLElement;
    // The bar holds the period and business type, so the header doesn't repeat them.
    expect(el.querySelector('.page-header [aria-label="Industry"]')).toBeNull();
    expect(el.querySelector('.filter-bar [aria-label="Business type"]')).not.toBeNull();
    expect(el.querySelector('.filter-bar app-period-picker')).not.toBeNull();

    fixture.componentInstance.filters.setIndustry('SALON');
    await fixture.whenStable();
    const list = http.expectOne((r) => r.url === `${base}/tenant-health`);
    expect(list.request.params.get('industry')).toBe('SALON');
    list.flush(ok([], META));
    // The header cards follow the same business type.
    expect(
      http
        .match((r) => r.url === `${base}/overview`)
        .pop()!
        .request.params.get('industry'),
    ).toBe('SALON');

    const sort = el.querySelector('.filter-bar [aria-label="Sort by"]') as HTMLSelectElement;
    sort.value = 'failed';
    sort.dispatchEvent(new Event('change'));
    const sorted = http.expectOne((r) => r.url === `${base}/tenant-health`);
    expect(sorted.request.params.get('sort')).toBe('failed');
    sorted.flush(ok([], META));
  });

  it('shows tenant health with the worst tenant opened in the side panel', async () => {
    const fixture = await setup(() => true, 'health');
    flushOverview();
    http
      .expectOne((r) => r.url === `${base}/tenant-health`)
      .flush(
        ok(
          [
            {
              tenant: { id: 'adm_9', businessName: 'Lash Lab' },
              quality: 'LOW',
              sent: 860,
              delivered: 697,
              failed: 163,
              optOuts: 16,
              marketing: 'PAUSED',
              dailyLimit: 200,
              approvalMode: 'EVERY_CAMPAIGN',
            },
          ],
          { ...META, byQuality: { GREEN: 2, MEDIUM: 1, LOW: 1 }, paused: 1 },
        ),
      );
    http
      .expectOne((r) => r.url === `${base}/tenant-health/adm_9`)
      .flush(
        ok({
          tenant: { id: 'adm_9', businessName: 'Lash Lab' },
          marketing: { status: 'PAUSED', dailyLimit: 200, approvalMode: 'EVERY_CAMPAIGN' },
          failureReasons: [
            { label: 'Number not on WhatsApp', count: 98 },
            { label: 'Customer opted out', count: 41 },
          ],
        }),
      );
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('81%');
    expect(el.textContent).toContain('1.9%');
    expect(el.textContent).toContain('Number not on WhatsApp');
    expect(el.textContent).toContain('Quality: Low (1)');

    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Resume sending'))!
      .click();
    const patch = http.expectOne(`${base}/tenant-health/adm_9`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ marketingStatus: 'ACTIVE' });
    patch.flush(ok({ marketing: { status: 'ACTIVE' } }));
    http.expectOne((r) => r.url === `${base}/tenant-health`).flush(ok([], META));
    flushOverview();
  });

  it('shows costs with the totals', async () => {
    const fixture = await setup(() => true, 'costs');
    flushOverview();
    http
      .expectOne((r) => r.url === `${base}/costs`)
      .flush(
        ok(
          [
            {
              tenant: { id: 'adm_1', businessName: 'Urban Cuts' },
              messages: 4120,
              cost: '412.00',
              share: 33,
            },
          ],
          {
            ...META,
            totals: {
              cost: '1248.00',
              messages: { count: 12480, changePercent: 8 },
              costPerMessage: '0.10',
            },
          },
        ),
      );
    await fixture.whenStable();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('₹1,248');
    expect(text).toContain('₹0.10');
    expect(text).toContain('Urban Cuts');
    expect(text).toContain('33%');
    expect(text).toContain('Total');
  });

  it('keeps system status under System & webhooks', async () => {
    const fixture = await setup(() => true, 'webhooks');
    flushOverview();
    http.expectOne(`${api}/super-admin/system/status`).flush(
      ok({
        status: 'DEGRADED',
        issues: ['3 background jobs failed in 24 h'],
        integrations: { razorpay: { configured: false } },
      }),
    );
    http.expectOne((r) => r.url === `${api}/super-admin/system/webhook-events`).flush(ok([], META));
    await fixture.whenStable();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Some systems need attention');
    expect(text).toContain('Razorpay');
    expect(text).toContain('Not configured');
  });

  it('calls nothing without messaging access', async () => {
    const fixture = await setup(() => false);
    expect(fixture.nativeElement.textContent).toContain('You don’t have access');
    http.expectNone(() => true);
  });
});

describe('messaging helpers', () => {
  it('works out rates from counts, and reads API rates given as fractions', () => {
    expect(rate(12058, 12330, 0.5)).toBe(97.8);
    expect(rate(0, 0, 0.978)).toBe(97.8);
    expect(rate(0, 0, 97.8)).toBe(97.8);
    expect(rate(0, 0, null)).toBeNull();
  });

  it('reads the header cards, with rates as fractions or from counts', () => {
    expect(readOverview(OVERVIEW)).toMatchObject({
      sent: 12480,
      sentChange: 8,
      deliveryRate: 97.8,
      deliveryTarget: 97,
      failureRate: 1.2,
      failedReasons: 3,
      waiting: 6,
      passedAllChecks: 4,
    });
    expect(
      readOverview({ sent: 1000, delivered: { count: 950, target: 0.97 }, failed: 20 }),
    ).toMatchObject({ deliveryRate: 95, deliveryTarget: 97, failureRate: 2 });
  });

  it('counts failed checks from the list or a summary', () => {
    expect(readCampaignRow(CAMPAIGN).issues).toBe(0);
    expect(
      readCampaignRow({
        ...CAMPAIGN,
        checks: [{ passed: false }, { passed: false }, { passed: true }],
      }).issues,
    ).toBe(2);
    expect(readCampaignRow({ id: 'x', checks: { failed: 1 } }).issues).toBe(1);
    expect(readCampaignRow({ id: 'x' }).issues).toBeNull();
  });

  it('reads the tenant panel and cost totals', () => {
    expect(
      readHealthDetail({ marketing: { status: 'PAUSED', pauseReason: 'Low delivery' } }),
    ).toMatchObject({ marketing: 'PAUSED', pauseReason: 'Low delivery' });
    expect(readCostTotals({ totals: { cost: '10', messages: 100 } })).toMatchObject({
      cost: 10,
      messages: 100,
    });
  });

  it('labels submit times as a time today, Yesterday, or a date', () => {
    const now = new Date(2026, 11, 29, 15, 0);
    expect(submittedLabel(new Date(2026, 11, 29, 11, 42).toISOString(), now)).toBe('11:42 am');
    expect(submittedLabel(new Date(2026, 11, 28, 9, 0).toISOString(), now)).toBe('Yesterday');
    expect(submittedLabel(new Date(2026, 11, 22, 9, 0).toISOString(), now)).toBe('22 Dec');
    expect(submittedLabel(null, now)).toBe('—');
  });

  it('turns status sections into tiles, splitting integration groups', () => {
    const s = readSystemStatus({
      database: { latencyMs: 9 },
      integrations: { whatsapp: { configured: true }, email: false },
      webhooks: { failed24h: 2 },
    });
    expect(s.checks.map((c) => [c.label, c.value, c.state])).toEqual([
      ['Database', '9 ms', 'OK'],
      ['WhatsApp', 'Configured', 'OK'],
      ['E-mail', 'Not configured', 'DEGRADED'],
      ['Webhooks', '2 failed', 'DEGRADED'],
    ]);
    expect(s.status).toBe('DEGRADED');
  });

  it('turns custom dates into India-day bounds and a label', () => {
    expect(periodFromDates('2026-12-01', '2026-12-01')).toEqual({
      from: '2026-11-30T18:30:00.000Z',
      to: '2026-12-01T18:29:59.999Z',
    });
    expect(datesLabel('2026-12-01', '2026-12-15', '2026-12-30')).toBe('1 Dec – 15 Dec');
    expect(datesLabel('2025-12-20', '2026-01-05', '2026-12-30')).toBe('20 Dec 2025 – 5 Jan');
    expect(datesLabel('2026-12-03', '2026-12-03', '2026-12-30')).toBe('3 Dec');
  });

  it('counts and fills template placeholders', () => {
    expect(placeholderCount('Hi {{1}}', 'pay {{2}} by {{3}}')).toBe(3);
    expect(fillPlaceholders('Hi {{1}}, pay {{2}}', ['Meena'])).toBe('Hi Meena, pay {{2}}');
  });
});
