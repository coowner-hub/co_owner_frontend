import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { authInterceptor } from '../../../../core/interceptors/auth.interceptor';
import { AuthService } from '../../../../core/services/auth.service';
import { META } from '../tenants/tenant-fixtures';
import { ViewAsService, jwtExpiry } from '../../services/view-as.service';
import { ViewAs, countdown, settingRows } from './view-as';

const api = environment.apiUrl;
const tenants = `${api}/super-admin/tenants`;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

/** An unsigned JWT that expires in `seconds` (the page only reads `exp`). */
function jwt(seconds = 900): string {
  const part = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${part({ alg: 'HS256' })}.${part({ exp: Math.floor(Date.now() / 1000) + seconds })}.sig`;
}

const OWNER = { user: { id: 'adm_1', email: 'owner@salon.test', role: 'ADMIN', name: 'Meena' } };

describe('ViewAs', () => {
  let http: HttpTestingController;

  async function setup(can = true) {
    TestBed.configureTestingModule({
      imports: [ViewAs],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { can: () => can, token: 'staff_token', currentUser$: of({ id: 'me' }) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ViewAs);
    fixture.detectChanges();
    await fixture.whenStable();
    if (can) {
      http
        .expectOne((r) => r.url === tenants)
        .flush(
          ok(
            [{ id: 'adm_1', name: 'Meena', email: 'owner@salon.test', businessName: 'Glow Salon' }],
            META,
          ),
        );
      await fixture.whenStable();
    }
    return fixture;
  }

  /** The profile tab's two reads, made with the tenant's token. */
  function flushProfile(token: string) {
    const me = http.expectOne(`${api}/auth/me`);
    expect(me.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(me.request.withCredentials).toBe(false);
    me.flush(ok(OWNER));
    http.expectOne(`${api}/auth/sessions`).flush(
      ok({
        sessions: [
          {
            sessionId: 's1',
            userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120',
            ipAddress: '1.2.3.4',
            createdAt: new Date().toISOString(),
            expiresAt: new Date().toISOString(),
            isCurrentSession: true,
          },
        ],
      }),
    );
  }

  afterEach(() => {
    TestBed.inject(ViewAsService).clear('');
    http?.verify();
  });

  it('starts a session for a picked tenant and shows the owner’s account with its token', async () => {
    const fixture = await setup();
    const token = jwt();
    fixture.componentInstance.start(fixture.componentInstance.tenantResults()![0]);
    const start = http.expectOne(`${tenants}/adm_1/impersonate`);
    expect(start.request.headers.get('Authorization')).toBe('Bearer staff_token');
    start.flush(
      ok({
        accessToken: token,
        impersonation: { id: 'imp_1', expiresAt: new Date(Date.now() + 900_000).toISOString() },
      }),
    );
    await fixture.whenStable();
    flushProfile(token);
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent as string;
    expect(text).toContain('Viewing Glow Salon as the owner');
    expect(text).toMatch(/ends in 1[45]:\d\d/);
    expect(text).toContain('owner@salon.test');
    expect(text).toContain('Chrome on Windows');

    // Ending it ends the impersonation at the API and closes the view.
    fixture.componentInstance.end();
    http.expectOne(`${tenants}/impersonations/imp_1/end`).flush(ok({}));
    await fixture.whenStable();
    expect(fixture.componentInstance.session()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'The session for Glow Salon was ended.',
    );
  });

  it('opens a pasted token after checking it, and finds its session to end it', async () => {
    const fixture = await setup();
    const token = jwt();
    const page = fixture.componentInstance;
    page.pasted.set(`Bearer ${token}`);
    page.openPasted();
    const me = http.expectOne(`${api}/auth/me`);
    expect(me.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    me.flush(ok(OWNER));
    http.expectOne(`${tenants}/adm_1/impersonations`).flush(
      ok({
        sessions: [{ id: 'imp_9', expiresAt: jwtExpiry(token), endedAt: null }],
      }),
    );
    await fixture.whenStable();
    flushProfile(token);
    expect(page.session()).toMatchObject({
      tenantId: 'adm_1',
      tenantName: 'Meena',
      sessionId: 'imp_9',
      source: 'pasted',
    });
  });

  it('refuses a staff token and an expired one', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.pasted.set(jwt());
    page.openPasted();
    http
      .expectOne(`${api}/auth/me`)
      .flush(ok({ user: { id: 'stf_1', role: 'SUPER_ADMIN', email: 'staff@koowner.test' } }));
    expect(page.pasteError()).toBe('This isn’t a tenant’s read-only token.');

    page.pasted.set(jwt(-60));
    page.openPasted();
    expect(page.pasteError()).toBe('This token has expired. Start a new session.');
    page.pasted.set('not a token');
    page.openPasted();
    expect(page.pasteError()).toBe('That doesn’t look like a token.');
  });

  it('shows the tenant’s tickets with the conversation, and closes on a 401', async () => {
    const fixture = await setup();
    const token = jwt();
    const viewAs = TestBed.inject(ViewAsService);
    viewAs.begin(
      { accessToken: token, sessionId: 'imp_1', expiresAt: '' },
      { id: 'adm_1', name: 'Glow Salon' },
    );
    await fixture.whenStable();
    flushProfile(token);

    const page = fixture.componentInstance;
    page.setTab('tickets');
    http
      .expectOne((r) => r.url === `${api}/support/tickets`)
      .flush(ok([{ id: 't1', number: 12, subject: 'Bill not printing', status: 'OPEN' }], META));
    await fixture.whenStable();
    page.showTicket(page.tickets()![0]);
    http.expectOne(`${api}/support/tickets/t1`).flush(
      ok({
        id: 't1',
        subject: 'Bill not printing',
        status: 'OPEN',
        messages: [{ id: 'm1', body: 'The printer is blank', author: { name: 'Meena' } }],
      }),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('The printer is blank');

    page.setTab('marketing');
    http
      .expectOne(`${api}/marketing/settings`)
      .flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
    http.expectOne((r) => r.url === `${api}/marketing/campaigns`);
    expect(viewAs.session()).toBeNull();
    expect(viewAs.endedNotice()).toContain('has ended or expired');
  });

  it('blocks anything but GET with a view-as token', async () => {
    await setup();
    const viewAs = TestBed.inject(ViewAsService);
    viewAs.begin({ accessToken: jwt(), sessionId: '', expiresAt: '' }, { id: 'adm_1', name: 'X' });
    // Reads are GET; the interceptor refuses other methods before they leave the browser.
    const { HttpClient, HttpContext } = await import('@angular/common/http');
    const { VIEW_AS_TOKEN } = await import('../../../../core/interceptors/auth.interceptor');
    let status = 0;
    TestBed.inject(HttpClient)
      .post(
        `${api}/marketing/campaigns`,
        {},
        { context: new HttpContext().set(VIEW_AS_TOKEN, 'x') },
      )
      .subscribe({ error: (e) => (status = e.status) });
    http.expectNone(`${api}/marketing/campaigns`);
    expect(status).toBe(403);
    http.match(() => true).forEach((r) => r.flush(ok(null)));
  });

  it('asks for full tenant access to start, but still allows pasting', async () => {
    const fixture = await setup(false);
    const text = (fixture.nativeElement as HTMLElement).textContent as string;
    expect(text).toContain('Starting a session needs full access to tenants');
    expect(text).toContain('Paste a token');
  });
});

describe('view-as helpers', () => {
  it('formats the countdown and the settings', () => {
    expect(countdown(725)).toBe('12:05');
    expect(countdown(9)).toBe('0:09');
    expect(
      settingRows({
        dailyLimit: 100,
        whatsappEnabled: true,
        audiences: [1, 2],
        credit: { balance: 250 },
      }),
    ).toEqual([
      { label: 'Daily limit', value: '100' },
      { label: 'Whatsapp enabled', value: 'Yes' },
      { label: 'Audiences', value: '2 items' },
      { label: 'Credit · Balance', value: '250' },
    ]);
  });
});
