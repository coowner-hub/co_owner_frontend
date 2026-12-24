import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/services/auth.service';
import { META } from '../tenants/tenant-fixtures';
import { readTicket, slaLabel } from '../../utils/ticket-read';
import { Tickets } from './tickets';

const base = `${environment.apiUrl}/super-admin/tickets`;
const ok = <T>(data: T, meta?: unknown) => ({ success: true, message: 'OK', data, meta });

const ticket = (overrides: Record<string, unknown> = {}) => ({
  id: 't_311',
  number: 311,
  reference: '#311',
  subject: 'Cannot print bill on 58 mm printer',
  category: 'TECHNICAL',
  priority: 'HIGH',
  status: 'OPEN',
  source: 'TENANT_APP',
  admin: { id: 'adm_1', businessName: 'Glow Salon' },
  requester: { id: 'u_1', name: 'Meena R' },
  assignee: { id: 'st_1', name: 'Priya' },
  sla: {
    firstReplyDueAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    breached: false,
    nearBreach: false,
    firstReplyMinutes: null,
  },
  firstRespondedAt: null,
  createdAt: '2026-12-23T08:00:00Z',
  lastMessageAt: '2026-12-23T08:00:00Z',
  ...overrides,
});

describe('Tickets', () => {
  let http: HttpTestingController;

  async function setup(can: (area: string, level?: string) => boolean = () => true) {
    TestBed.configureTestingModule({
      imports: [Tickets],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Tickets);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function flushStart() {
    http
      .expectOne(`${base}/summary`)
      .flush(
        ok({
          open: 7,
          unassigned: 1,
          mine: 3,
          nearSla: 2,
          breached: 0,
          firstReplyMinutes: 38,
          solvedThisWeek: 23,
        }),
      );
    const list = http.expectOne((r) => r.url === base);
    expect(list.request.params.get('tab')).toBe('all');
    list.flush(
      ok([ticket()], { ...META, tabs: { all: 7, mine: 3, unassigned: 1, near_sla: 2, solved: 4 } }),
    );
    http.expectOne(`${base}/assignees`).flush(
      ok([
        { id: 'st_1', name: 'Priya', openCount: 3 },
        { id: 'st_2', name: 'Rahul', openCount: 1 },
      ]),
    );
  }

  afterEach(() => http?.verify());

  it('shows the counters, tab counts and the queue from the API', async () => {
    const fixture = await setup();
    flushStart();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2 near SLA');
    expect(text).toContain('38m');
    expect(text).toContain('23 solved this week');
    expect(text).toContain('Near SLA');
    expect(text).toContain('#311');
    expect(text).toContain('Glow Salon · Priya');
    expect(text).toContain('2h left');
  });

  it('opens a ticket with its messages and replies with a public answer', async () => {
    const fixture = await setup();
    flushStart();
    const page = fixture.componentInstance;

    page.open('t_311');
    http.expectOne(`${base}/t_311`).flush(
      ok(
        ticket({
          messages: [
            {
              id: 'm1',
              body: 'Printer prints blank',
              isInternal: false,
              author: { name: 'Meena R', type: 'TENANT' },
              createdAt: '2026-12-23T08:00:00Z',
            },
            {
              id: 'm2',
              body: 'Check driver',
              isInternal: true,
              author: { name: 'Priya' },
              createdAt: '2026-12-23T08:05:00Z',
            },
          ],
        }),
      ),
    );
    await fixture.whenStable();
    let text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Printer prints blank');
    expect(text).toContain('Internal note');

    page.replyForm.setValue({ body: 'Please update the driver', isInternal: false });
    page.sendReply(true);
    const reply = http.expectOne(`${base}/t_311/messages`);
    expect(reply.request.body).toEqual({
      body: 'Please update the driver',
      isInternal: false,
      status: 'SOLVED',
    });
    reply.flush(ok({}));

    http.expectOne(`${base}/t_311`).flush(ok(ticket({ status: 'SOLVED' })));
    http.expectOne((r) => r.url === base).flush(ok([ticket({ status: 'SOLVED' })], META));
    http.expectOne(`${base}/summary`).flush(ok({ open: 6 }));
    await fixture.whenStable();
    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Reply sent, ticket solved');
  });

  it('changes the assignee with a PATCH and can unassign', async () => {
    const fixture = await setup();
    flushStart();
    const page = fixture.componentInstance;
    page.open('t_311');
    http.expectOne(`${base}/t_311`).flush(ok(ticket()));

    page.setAssignee('');
    const req = http.expectOne(`${base}/t_311`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ assigneeId: null });
    req.flush(ok(ticket({ assignee: null })));
    http.expectOne(`${base}/summary`).flush(ok({ open: 7, unassigned: 2 }));
    expect(page.selected()?.assignee).toBeNull();
  });

  it('logs a new ticket for a tenant', async () => {
    const fixture = await setup();
    flushStart();
    const page = fixture.componentInstance;
    page.openCreate();
    await new Promise((r) => setTimeout(r, 300));
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/super-admin/tenants`)
      .flush(ok([{ id: 'adm_1', name: 'Meena R', businessName: 'Glow Salon' }], META));

    page.createForm.patchValue({
      adminId: 'adm_1',
      subject: 'Add a second branch',
      body: 'Owner called',
      priority: 'NORMAL',
    });
    page.createTicket();
    const req = http.expectOne((r) => r.url === base && r.method === 'POST');
    expect(req.request.body).toEqual({
      adminId: 'adm_1',
      subject: 'Add a second branch',
      body: 'Owner called',
      category: 'TECHNICAL',
      priority: 'NORMAL',
      assigneeId: null,
    });
    req.flush(ok(ticket({ id: 't_312', reference: '#312' })));
    http.expectOne((r) => r.url === base && r.method === 'GET').flush(ok([], META));
    http.expectOne(`${base}/summary`).flush(ok({}));
    http.expectOne(`${base}/t_312`).flush(ok(ticket({ id: 't_312' })));
    expect(page.createOpen()).toBe(false);
  });

  it('calls nothing without ticket access', async () => {
    const fixture = await setup(() => false);
    expect(fixture.nativeElement.textContent).toContain('You don’t have access to tickets.');
    http.expectNone(() => true);
  });
});

describe('ticket readers', () => {
  it('reads people from the untyped admin/assignee objects', () => {
    const t = readTicket(ticket({ priority: 'WEIRD' }));
    expect(t.tenant).toEqual({ id: 'adm_1', name: 'Glow Salon' });
    expect(t.assignee).toEqual({ id: 'st_1', name: 'Priya' });
    expect(t.priority).toBe('NORMAL');
  });

  it('describes the first-reply SLA', () => {
    const now = Date.parse('2026-12-23T10:00:00Z');
    const due = (iso: string, extra: Record<string, unknown> = {}) =>
      slaLabel(
        readTicket(
          ticket({
            sla: {
              firstReplyDueAt: iso,
              breached: false,
              nearBreach: false,
              firstReplyMinutes: null,
              ...extra,
            },
          }),
        ),
        now,
      );
    expect(due('2026-12-23T10:45:00Z', { nearBreach: true })).toEqual({
      text: '45m left',
      state: 'risk',
    });
    expect(due('2026-12-23T09:30:00Z')).toEqual({ text: 'Overdue 30m', state: 'breached' });
    expect(
      slaLabel(readTicket(ticket({ firstRespondedAt: 'x', sla: { firstReplyMinutes: 38 } })), now),
    ).toEqual({
      text: 'Replied in 38m',
      state: 'met',
    });
  });
});
