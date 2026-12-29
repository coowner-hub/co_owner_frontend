import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { environment } from '../../../../../../environments/environment';
import { AuthService } from '../../../../../core/services/auth.service';
import { CampaignReview } from './campaign-review';

const base = `${environment.apiUrl}/super-admin/messaging/campaigns`;
const ok = <T>(data: T) => ({ success: true, message: 'OK', data });

const DETAIL = {
  id: 'cmp_1',
  name: 'We miss you',
  status: 'PENDING_REVIEW',
  tenant: { id: 'adm_1', businessName: 'Glow Salon' },
  quality: 'GREEN',
  audience: { label: 'Inactive 30 days' },
  recipientCount: 31,
  estimatedCost: '3.10',
  offer: '20% off, 7 days',
  sendAt: '2026-12-29T12:30:00.000Z',
  preview: {
    header: 'Glow Salon',
    body: 'Hi Priya, we miss you!',
    footer: 'Book now · Reply STOP to opt out',
  },
  checks: [
    { key: 'OPTED_IN', label: 'Customers have opted in', passed: true },
    { key: 'DAILY_LIMIT', label: 'Within daily limit', passed: false, detail: '250 over' },
  ],
  tenantStats: { deliveryRate: 0.979, optOutRate: 0.003, approved: 5, rejected: 1 },
  nextCampaignId: 'cmp_2',
};

describe('CampaignReview', () => {
  let http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  async function setup(can: (area: string, level?: string) => boolean = () => true) {
    params = new BehaviorSubject(convertToParamMap({ id: 'cmp_1' }));
    TestBed.configureTestingModule({
      imports: [CampaignReview],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CampaignReview);
    fixture.detectChanges();
    http.expectOne(`${base}/cmp_1`).flush(ok(DETAIL));
    if (can('MESSAGING', 'EDIT')) {
      http.expectOne(`${base}/reject-reasons`).flush(
        ok([
          { key: 'MISSING_OPT_OUT', label: 'Missing opt-out line' },
          { key: 'OTHER', label: 'Other' },
        ]),
      );
    }
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http?.verify());

  it('shows the campaign, preview, checks and tenant numbers', async () => {
    const fixture = await setup();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Review: We miss you');
    expect(text).toContain('Inactive 30 days');
    expect(text).toContain('₹3.10');
    expect(text).toContain('20% off, 7 days');
    expect(text).toContain('Hi Priya, we miss you!');
    expect(text).toContain('1 of 2 passed');
    expect(text).toContain('250 over');
    expect(text).toContain('97.9%');
    expect(text).toContain('0.3%');
    expect(text).toContain('5 approved, 1 rejected');
    expect(text).toContain('Approve campaign');
    expect(text).toContain('Next campaign in queue');
  });

  it('approves, then reads the campaign again', async () => {
    const fixture = await setup();
    const el = fixture.nativeElement as HTMLElement;
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Approve campaign'))!
      .click();
    const approve = http.expectOne(`${base}/cmp_1/approve`);
    expect(approve.request.method).toBe('POST');
    approve.flush(ok({ ...DETAIL, status: 'AWAITING_PAYMENT' }));
    http.expectOne(`${base}/cmp_1`).flush(ok({ ...DETAIL, status: 'AWAITING_PAYMENT' }));
    await fixture.whenStable();
    expect(el.textContent).toContain('Campaign approved');
    expect(el.textContent).toContain('Awaiting payment');
    expect(el.textContent).toContain('Record manual payment');
  });

  it('needs a note to reject with “Other”, and sends the reason and note', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.rejectForm.setValue({ reason: 'OTHER', note: '' });
    page.reject();
    http.expectNone(`${base}/cmp_1/reject`);
    expect(page.fieldErrors()['note']).toContain('Other');

    page.rejectForm.setValue({ reason: 'OTHER', note: 'Offer ends before the send date' });
    page.reject();
    const reject = http.expectOne(`${base}/cmp_1/reject`);
    expect(reject.request.body).toEqual({
      reason: 'OTHER',
      note: 'Offer ends before the send date',
    });
    reject.flush(ok({ ...DETAIL, status: 'REJECTED' }));
    http.expectOne(`${base}/cmp_1`).flush(ok({ ...DETAIL, status: 'REJECTED' }));
  });

  it('opens the next campaign in the queue', async () => {
    const fixture = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.componentInstance.next();
    expect(navigate).toHaveBeenCalledWith(['/super-admin/messaging/campaigns', 'cmp_2']);
  });

  it('hides the decision for read-only staff', async () => {
    const fixture = await setup((area, level) => area === 'MESSAGING' && level === 'VIEW');
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Approve campaign');
    expect(text).not.toContain('Reject campaign');
    expect(text).not.toContain('Cancel this campaign');
  });
});
