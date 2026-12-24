import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';

import { branchForm } from '../tenant-forms';
import { BranchFields } from './branch-fields';

describe('BranchFields', () => {
  it('marks the address optional unless it is required, and shows API errors', async () => {
    TestBed.configureTestingModule({ imports: [BranchFields] });
    const form = branchForm(TestBed.inject(FormBuilder).nonNullable, false);
    const fixture = TestBed.createComponent(BranchFields);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('errors', { branchCode: 'Code already used by another branch' });
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Address (optional)');
    expect(text).toContain('Code already used by another branch');

    fixture.componentRef.setInput('requireAddress', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Address (optional)');
  });

  it('checks the branch code format', () => {
    const form = branchForm(new FormBuilder().nonNullable, true);
    form.controls.branchCode.setValue('MAIN 1');
    expect(form.controls.branchCode.valid).toBe(false);
    form.controls.branchCode.setValue('MAIN_1');
    expect(form.controls.branchCode.valid).toBe(true);
    expect(form.controls.city.valid).toBe(false);
  });
});
