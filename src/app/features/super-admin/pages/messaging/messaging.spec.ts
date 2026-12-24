import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { META } from '../tenants/tenant-fixtures';
import { rate, readSystemStatus } from '../../utils/messaging-read';
import { Messaging } from './messaging';
import { fillPlaceholders, placeholderCount } from './messaging-templates/messaging-templates';

const api = environment.apiUrl;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

describe('Messaging', () => {
  let http: HttpTestingController;

  async function setup(can: (area: string, level?: string) => boolean = () => true) {
    TestBed.configureTestingModule({
      imports: [Messaging],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Messaging);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => {
    // The public health check runs next to every status load.
    http?.match(`${api}/health`).forEach((r) => r.flush(ok({ status: 'ok', version: '1.0.0' })));
    http?.verify();
  });

  it('shows delivery, tenant numbers and system status from the API', async () => {
    const fixture = await setup();
    http.expectOne(`${api}/super-admin/system/status`).flush(
      ok({
        status: 'DEGRADED',
        issues: ['3 background jobs failed in 24 h'],
        database: { status: 'OK', latencyMs: 12 },
        integrations: { whatsapp: { configured: true }, razorpay: { configured: false } },
        latency: { p50: 40, p95: 180, p99: 320 },
      }),
    );
    const summary = http.expectOne((r) => r.url === `${api}/super-admin/messaging/summary`);
    expect(summary.request.params.get('from')).toBeTruthy();
    summary.flush(
      ok({
        total: 12480,
        sent: 12330,
        delivered: 12058,
        read: 9000,
        failed: 150,
        cost: '1240.00',
        byDay: [{ date: '2026-12-22', sent: 6000, delivered: 5900, failed: 60 }],
        byPurpose: [{ purpose: 'BILLING_DUE_SOON', total: 300, failed: 4 }],
      }),
    );
    http
      .expectOne((r) => r.url === `${api}/super-admin/messaging/tenants`)
      .flush(
        ok(
          [
            {
              admin: { id: 'adm_9', businessName: 'Lash Lab' },
              total: 860,
              sent: 860,
              delivered: 697,
              failed: 163,
              cost: '86.00',
              quality: 'LOW',
            },
          ],
          META,
        ),
      );
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Some systems need attention');
    expect(text).toContain('3 background jobs failed in 24 h');
    expect(text).toContain('12,480');
    expect(text).toContain('97.8%');
    expect(text).toContain('1.2%');
    expect(text).toContain('₹1,240');
    expect(text).toContain('Renewal due soon');
    expect(text).toContain('Lash Lab');
    expect(text).toContain('81%');
    expect(text).toContain('Razorpay');
    expect(text).toContain('Not configured');
    expect(text).toContain('180 ms');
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

  it('counts and fills template placeholders', () => {
    expect(placeholderCount('Hi {{1}}', 'pay {{2}} by {{3}}')).toBe(3);
    expect(fillPlaceholders('Hi {{1}}, pay {{2}}', ['Meena'])).toBe('Hi Meena, pay {{2}}');
  });
});
