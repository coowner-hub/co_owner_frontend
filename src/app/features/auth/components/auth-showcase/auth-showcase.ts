import { Component } from '@angular/core';

/**
 * Decorative marketing panel shown beside the login form.
 * Values are static showcase data until a public stats API exists.
 */
@Component({
  selector: 'app-auth-showcase',
  standalone: true,
  templateUrl: './auth-showcase.html',
  styleUrl: './auth-showcase.css'
})
export class AuthShowcase {

  readonly stats = [
    { label: 'Total Businesses', value: '128', meta: '+12 mo', highlight: true },
    { label: 'Active Modules', value: '08', meta: 'Core suite', highlight: false },
    { label: 'Active Users', value: '642', meta: 'Isolated', highlight: false }
  ];

  readonly activity = [
    { name: 'Northstar Group', detail: 'Workspace created • Modules assigned', status: 'Active' },
    { name: 'Urban Workspace', detail: 'Permissions & roles updated', status: 'Updated' },
    { name: 'Brightway Enterprises', detail: 'Workspace setup in progress', status: 'Pending' }
  ];

  readonly suiteHealth = [
    { name: 'WhatsApp Billing', value: 99, tone: 'accent' },
    { name: 'Face Attendance', value: 94, tone: 'success' },
    { name: 'HR & Payroll', value: 91, tone: 'light' }
  ];

  readonly modules = ['WhatsApp Billing', 'Face Attendance', 'HR & Payroll', 'AI Dashboard'];
}
