
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-dashboard-placeholder',
  standalone: true,
  template: `
    <main class="dashboard-placeholder">
      <h1>{{ role }} Dashboard</h1>

      <p>
        Welcome to your KoOwner workspace.
      </p>

      <p>
        Dashboard design and modules will be
        implemented in the next phase.
      </p>
    </main>
  `,
  styles: [`
    .dashboard-placeholder {
      min-height: 100vh;
      padding: 40px;
      background: var(--color-background);
      color: var(--color-text-primary);
    }

    h1 {
      color: var(--color-primary);
    }
  `]
})
export class DashboardPlaceholder {

  private route = inject(ActivatedRoute);

  role = this.route.snapshot.data['role'] || 'User';
}
