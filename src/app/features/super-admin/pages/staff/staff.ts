import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { AuthService } from '../../../../core/services/auth.service';
import { AccountStatus, PaginationMeta, PlatformRole } from '../../../../core/models/api.model';
import { apiErrorMessage, apiFieldErrors } from '../../../../shared/utils/api-error';
import { formatDate, formatDateTime, timeAgo } from '../../../../shared/utils/date-format';
import { STRONG_PASSWORD, generatePassword } from '../../../../shared/utils/password';
import { initials } from '../../data/super-admin.mock';
import {
  ACCOUNT_STATUS_LABELS,
  PLATFORM_ROLE_LABELS,
  RolePermissions,
  StaffMember,
} from '../../models/staff.model';
import { StaffService } from '../../services/staff.service';

const PAGE_SIZE = 20;

/** Koowner's own team: who can sign in to this portal and what each role may do. */
@Component({
  selector: 'app-super-admin-staff',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './staff.html',
  styleUrl: './staff.css',
})
export class Staff {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly staffApi = inject(StaffService);
  private readonly auth = inject(AuthService);

  readonly initials = initials;
  readonly timeAgo = timeAgo;
  readonly formatDate = formatDate;
  readonly formatDateTime = formatDateTime;
  readonly roleLabels = PLATFORM_ROLE_LABELS;
  readonly statusLabels = ACCOUNT_STATUS_LABELS;
  readonly roleOptions = Object.keys(PLATFORM_ROLE_LABELS) as PlatformRole[];
  readonly statusOptions = Object.keys(ACCOUNT_STATUS_LABELS) as AccountStatus[];

  /** Only staff with FULL access to STAFF can add or change people; the rest see a read-only page. */
  readonly canManage = this.auth.can('STAFF', 'FULL');
  readonly selfId = this.auth.currentUser?.id ?? null;

  // ---------- List ----------

  readonly staff = signal<StaffMember[]>([]);
  readonly meta = signal<PaginationMeta | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');

  readonly search = signal('');
  readonly roleFilter = signal<PlatformRole | ''>('');
  readonly statusFilter = signal<AccountStatus | ''>('');
  readonly page = signal(1);
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly hasFilters = computed(
    () => !!this.search().trim() || !!this.roleFilter() || !!this.statusFilter(),
  );

  constructor() {
    this.load();
    this.loadRoles();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.searchTimer);
      clearTimeout(this.toastTimer);
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.staffApi
      .list({
        search: this.search().trim(),
        platformRole: this.roleFilter(),
        status: this.statusFilter(),
        page: this.page(),
        limit: PAGE_SIZE,
      })
      .subscribe({
        next: ({ data, meta }) => {
          this.staff.set(data);
          this.meta.set(meta);
          this.loading.set(false);
        },
        error: (err) => {
          this.loadError.set(apiErrorMessage(err, 'Couldn’t load staff.'));
          this.loading.set(false);
        },
      });
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 300);
  }

  setRoleFilter(value: string): void {
    this.roleFilter.set(value as PlatformRole | '');
    this.applyFilters();
  }

  setStatusFilter(value: string): void {
    this.statusFilter.set(value as AccountStatus | '');
    this.applyFilters();
  }

  clearFilters(): void {
    this.search.set('');
    this.roleFilter.set('');
    this.statusFilter.set('');
    this.applyFilters();
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.load();
  }

  private applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  // ---------- Permissions (read-only, defined by the backend) ----------

  readonly rolePermissions = signal<RolePermissions | null>(null);
  readonly rolesError = signal('');

  loadRoles(): void {
    this.rolesError.set('');
    this.staffApi.roles().subscribe({
      next: (matrix) => this.rolePermissions.set(matrix),
      error: (err) => this.rolesError.set(apiErrorMessage(err, 'Couldn’t load permissions.')),
    });
  }

  roleLabel(role: PlatformRole): string {
    return (
      this.rolePermissions()?.roles.find((r) => r.value === role)?.label ??
      PLATFORM_ROLE_LABELS[role]
    );
  }

  levelClass(level: string): string {
    return level.toLowerCase();
  }

  levelLabel(level: string): string {
    return level.charAt(0) + level.slice(1).toLowerCase();
  }

  // ---------- Staff detail ----------

  readonly selected = signal<StaffMember | null>(null);
  readonly busy = signal(false);
  /** Which status change is waiting for a reason, if any. */
  readonly statusAction = signal<'suspend' | 'activate' | null>(null);

  readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    phone: [
      '',
      [Validators.minLength(10), Validators.maxLength(15), Validators.pattern(/^\+?\d+$/)],
    ],
  });

  readonly reasonForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(500)]],
  });

  isSelf(member: StaffMember): boolean {
    return member.id === this.selfId;
  }

  open(member: StaffMember): void {
    this.createOpen.set(false);
    this.created.set(null);
    this.statusAction.set(null);
    this.selected.set(member);
    this.editForm.reset({ name: member.name, phone: member.phone ?? '' });
    if (!this.canManage) this.editForm.disable();
  }

  changeRole(member: StaffMember, role: PlatformRole): void {
    if (member.platformRole === role || this.busy()) return;
    this.busy.set(true);
    this.staffApi.update(member.id, { platformRole: role }).subscribe({
      next: (updated) => {
        this.replace(updated);
        this.busy.set(false);
        this.showToast(`${updated.name} is now ${this.roleLabel(updated.platformRole)}`);
      },
      error: (err) => {
        this.busy.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t change the role.'), true);
      },
    });
  }

  saveDetails(member: StaffMember): void {
    if (this.editForm.invalid || this.busy()) {
      this.editForm.markAllAsTouched();
      return;
    }
    const { name, phone } = this.editForm.getRawValue();
    this.busy.set(true);
    this.staffApi.update(member.id, { name: name.trim(), phone: phone.trim() || null }).subscribe({
      next: (updated) => {
        this.replace(updated);
        this.editForm.reset({ name: updated.name, phone: updated.phone ?? '' });
        this.busy.set(false);
        this.showToast('Details saved');
      },
      error: (err) => {
        this.busy.set(false);
        this.showToast(apiErrorMessage(err, 'Couldn’t save the details.'), true);
      },
    });
  }

  askStatusChange(action: 'suspend' | 'activate'): void {
    this.reasonForm.reset();
    this.statusAction.set(action);
  }

  confirmStatusChange(member: StaffMember): void {
    const action = this.statusAction();
    if (!action || this.busy()) return;
    if (this.reasonForm.invalid) {
      this.reasonForm.markAllAsTouched();
      return;
    }
    const reason = this.reasonForm.getRawValue().reason.trim();
    const request =
      action === 'suspend'
        ? this.staffApi.suspend(member.id, reason)
        : this.staffApi.activate(member.id, reason);

    this.busy.set(true);
    request.subscribe({
      next: (updated) => {
        this.replace(updated);
        this.statusAction.set(null);
        this.busy.set(false);
        this.showToast(
          action === 'suspend'
            ? `${updated.name} suspended and signed out of every device`
            : `${updated.name} reactivated`,
        );
      },
      error: (err) => {
        this.busy.set(false);
        this.showToast(apiErrorMessage(err, `Couldn’t ${action} this account.`), true);
      },
    });
  }

  reasonInvalid(): boolean {
    const control = this.reasonForm.controls.reason;
    return control.invalid && control.touched;
  }

  editInvalid(name: 'name' | 'phone'): boolean {
    const control = this.editForm.controls[name];
    return control.invalid && control.touched;
  }

  // ---------- Create staff ----------

  readonly createOpen = signal(false);
  readonly submitted = signal(false);
  readonly createErrors = signal<Record<string, string>>({});
  /** Shown once after creating someone, so the temporary password can be passed on. */
  readonly created = signal<{ member: StaffMember; password: string } | null>(null);

  readonly createForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: [
      '',
      [Validators.minLength(10), Validators.maxLength(15), Validators.pattern(/^\+?\d+$/)],
    ],
    platformRole: ['SUPPORT' as PlatformRole, Validators.required],
    initialPassword: ['', [Validators.required, Validators.pattern(STRONG_PASSWORD)]],
  });

  openCreate(): void {
    this.selected.set(null);
    this.created.set(null);
    this.createErrors.set({});
    this.submitted.set(false);
    this.createForm.reset();
    this.createForm.controls.initialPassword.setValue(generatePassword());
    this.createOpen.set(true);
  }

  regeneratePassword(): void {
    this.createForm.controls.initialPassword.setValue(generatePassword());
  }

  create(): void {
    this.submitted.set(true);
    this.createErrors.set({});
    if (this.createForm.invalid || this.busy()) {
      this.createForm.markAllAsTouched();
      return;
    }
    const { name, email, phone, platformRole, initialPassword } = this.createForm.getRawValue();
    this.busy.set(true);
    this.staffApi
      .create({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        platformRole,
        initialPassword,
      })
      .subscribe({
        next: (member) => {
          this.busy.set(false);
          this.created.set({ member, password: initialPassword });
          this.load();
        },
        error: (err) => {
          this.busy.set(false);
          this.createErrors.set(apiFieldErrors(err));
          this.showToast(apiErrorMessage(err, 'Couldn’t create this staff member.'), true);
        },
      });
  }

  createInvalid(name: keyof typeof this.createForm.controls): boolean {
    const control = this.createForm.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  copyPassword(password: string): void {
    navigator.clipboard?.writeText(password).then(
      () => this.showToast('Password copied'),
      () => this.showToast('Couldn’t copy. Select the password and copy it yourself.', true),
    );
  }

  @HostListener('document:keydown.escape')
  closePanels(): void {
    this.createOpen.set(false);
    this.created.set(null);
    this.selected.set(null);
    this.statusAction.set(null);
  }

  // ---------- Helpers ----------

  readonly toast = signal('');
  readonly toastError = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  private replace(updated: StaffMember): void {
    this.staff.update((list) => list.map((s) => (s.id === updated.id ? updated : s)));
    if (this.selected()?.id === updated.id) this.selected.set(updated);
  }

  private showToast(message: string, error = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastError.set(error);
    this.toastTimer = setTimeout(() => this.toast.set(''), error ? 5000 : 3000);
  }
}
