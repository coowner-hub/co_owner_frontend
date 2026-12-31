import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { PLATFORM_ROLE_LABELS } from '../../features/super-admin/models/staff.model';
import { canOpenPage, firstOpenPage } from '../../features/super-admin/super-admin-access';

type NavIcon =
  | 'dashboard'
  | 'tenants'
  | 'onboarding'
  | 'plans'
  | 'billing'
  | 'messaging'
  | 'tickets'
  | 'view-as'
  | 'industries'
  | 'audit'
  | 'staff'
  | 'account';

interface NavItem {
  label: string;
  path: string;
  icon: NavIcon;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Shell for the Super Admin portal: navy sidebar plus the routed page. */
@Component({
  selector: 'app-super-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './super-admin-layout.html',
  styleUrl: './super-admin-layout.css',
})
export class SuperAdminLayout {
  private authService = inject(AuthService);
  private router = inject(Router);
  readonly themeService = inject(ThemeService);

  readonly version = 'v4.2';
  readonly sidebarOpen = signal(false);

  readonly nav: NavGroup[] = [
    {
      title: 'Overview',
      items: [
        { label: 'Dashboard', path: '/super-admin/dashboard', icon: 'dashboard' },
        { label: 'Tenants', path: '/super-admin/tenants', icon: 'tenants' },
        { label: 'Onboarding', path: '/super-admin/onboarding', icon: 'onboarding' },
      ],
    },
    {
      title: 'Revenue',
      items: [
        { label: 'Plans & free trial', path: '/super-admin/plans', icon: 'plans' },
        { label: 'Billing', path: '/super-admin/billing', icon: 'billing' },
      ],
    },
    {
      title: 'Operations',
      items: [
        { label: 'Messaging & health', path: '/super-admin/messaging', icon: 'messaging' },
        { label: 'Tickets', path: '/super-admin/tickets', icon: 'tickets' },
        { label: 'View as tenant', path: '/super-admin/view-as', icon: 'view-as' },
      ],
    },
    {
      title: 'Product',
      items: [{ label: 'Industries & flags', path: '/super-admin/industries', icon: 'industries' }],
    },
    {
      title: 'Admin',
      items: [
        { label: 'Audit log', path: '/super-admin/audit', icon: 'audit' },
        { label: 'Staff & roles', path: '/super-admin/staff', icon: 'staff' },
        { label: 'My account', path: '/super-admin/account', icon: 'account' },
      ],
    },
  ];

  /** Re-read when the user (and so their permissions) changes. */
  private readonly user = toSignal(this.authService.currentUser$, {
    initialValue: this.authService.currentUser,
  });

  /** Only the pages this staff member may open; groups left empty are dropped. */
  readonly visibleNav = computed<NavGroup[]>(() => {
    this.user();
    return this.nav
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canOpenPage(this.authService, item.path.replace('/super-admin/', '')),
        ),
      }))
      .filter((group) => group.items.length);
  });

  /** Where the logo goes: the dashboard, or the first page they may open. */
  readonly homePath = computed(() => {
    this.user();
    return firstOpenPage(this.authService);
  });

  /** "Support", "Finance"… under the name, instead of "Super Admin" for everyone. */
  readonly roleLabel = computed(() => {
    const user = this.user();
    const role = user?.platformRole ?? (user?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : null);
    return role ? PLATFORM_ROLE_LABELS[role] : 'Staff';
  });

  get userName(): string {
    return this.authService.currentUser?.name || 'Super Admin';
  }

  get initials(): string {
    return this.userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  logout(): void {
    this.authService.logout().subscribe({
      complete: () => this.router.navigateByUrl('/auth/login'),
    });
  }
}
