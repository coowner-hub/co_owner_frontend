import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

type NavIcon =
  | 'dashboard'
  | 'tenants'
  | 'onboarding'
  | 'plans'
  | 'billing'
  | 'messaging'
  | 'tickets'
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
