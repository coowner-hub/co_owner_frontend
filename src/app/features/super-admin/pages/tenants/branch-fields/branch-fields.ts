import { Component, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';

import { BranchForm } from '../tenant-forms';

/** Branch name, code, address and contact inputs; the parent owns the form and submits it. */
@Component({
  selector: 'app-branch-fields',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './branch-fields.html',
  styleUrl: './branch-fields.css',
})
export class BranchFields {
  readonly form = input.required<FormGroup<BranchForm['controls']>>();
  /** Address, city, state and pincode are required when creating a tenant. */
  readonly requireAddress = input(false);
  readonly submitted = input(false);
  /** Field errors from the API, keyed by request field name. */
  readonly errors = input<Record<string, string>>({});
  /** The branch code is fixed for edits in some flows; allow turning the input off. */
  readonly lockCode = input(false);

  invalid(name: keyof BranchForm['controls']): boolean {
    const control = this.form().controls[name];
    return control.invalid && (control.touched || this.submitted());
  }
}
