import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../../../../environments/environment';
import { AuthService } from '../../../../../core/services/auth.service';
import { MessageTemplate } from '../../../models/messaging.model';
import { waSegments } from '../wa-message/wa-message';
import { MessagingTemplates } from './messaging-templates';

const base = `${environment.apiUrl}/super-admin/messaging`;
const ok = <T>(data: T) => ({ success: true, message: 'OK', data });

const TEMPLATE: MessageTemplate = {
  id: 'tpl_1',
  name: 'billing_due_soon',
  language: 'en',
  category: 'UTILITY',
  status: 'DRAFT',
  purpose: 'BILLING_DUE_SOON',
  headerText: 'Renewal due',
  bodyText: 'Hi {{1}}, your *{{2}}* plan ends on {{3}}.',
  footerText: 'Koowner',
  exampleValues: ['Meena', 'Growth'],
};

describe('MessagingTemplates', () => {
  let http: HttpTestingController;

  async function setup() {
    TestBed.configureTestingModule({
      imports: [MessagingTemplates],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { can: () => true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MessagingTemplates);
    http.expectOne(`${base}/templates`).flush(ok([TEMPLATE]));
    http.expectOne(`${base}/purposes`).flush(ok([]));
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => http?.verify());

  it('shows each template as a WhatsApp message with its example values filled in', async () => {
    const fixture = await setup();
    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector('.tpl') as HTMLElement;
    expect(card.querySelector('.tpl-name strong')?.textContent).toContain('billing_due_soon');
    expect(card.textContent).toContain('3 variables');
    expect(card.querySelector('.wa-header')?.textContent?.trim()).toBe('Renewal due');
    expect(card.querySelector('.wa-body')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Hi Meena, your Growth plan ends on {{3}}.',
    );
    expect(card.querySelector('.wa-footer')?.textContent).toContain('Koowner');
    // No example for {{3}} yet: it stays visible as a placeholder.
    expect(card.querySelector('.var.empty')?.textContent).toBe('{{3}}');
    expect(card.textContent).toContain('Submit to Meta');
  });

  it('shows a live phone preview in the editor', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.openEdit(TEMPLATE);
    http.expectOne(`${base}/templates/tpl_1`).flush(ok(TEMPLATE));
    page.form.controls.bodyText.setValue('Hello {{1}}');
    page.refreshPreview();
    fixture.detectChanges();
    await fixture.whenStable();
    const phone = (fixture.nativeElement as HTMLElement).querySelector('.tpl-live .wa.phone');
    expect(phone?.querySelector('.wa-body')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Hello Meena',
    );
  });
});

describe('waSegments', () => {
  it('reads WhatsApp formatting and fills variables', () => {
    expect(waSegments('Hi {{1}}, *pay* _now_ ~x~ {{2}}', ['Meena'])).toEqual([
      { text: 'Hi ' },
      { text: 'Meena', variable: 1, empty: false },
      { text: ', ' },
      { text: 'pay', bold: true, italic: false, strike: false },
      { text: ' ' },
      { text: 'now', bold: false, italic: true, strike: false },
      { text: ' ' },
      { text: 'x', bold: false, italic: false, strike: true },
      { text: ' ' },
      { text: '{{2}}', variable: 2, empty: true },
    ]);
    expect(waSegments('*{{1}}*', ['Growth'])).toEqual([
      { text: 'Growth', variable: 1, empty: false, bold: true, italic: false, strike: false },
    ]);
    expect(waSegments(null)).toEqual([]);
  });
});
