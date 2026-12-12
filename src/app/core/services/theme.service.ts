
import { Injectable, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

export type ThemeMode = 'light' | 'dark';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {

  private document = inject(DOCUMENT);

  private readonly storageKey = 'koowner-theme';

  private currentTheme: ThemeMode = 'light';

  constructor() {
    this.initializeTheme();
  }

  private initializeTheme(): void {

    const savedTheme = localStorage.getItem(
      this.storageKey
    ) as ThemeMode | null;

    this.setTheme(
      savedTheme === 'dark' ? 'dark' : 'light'
    );
  }

  setTheme(theme: ThemeMode): void {

    this.currentTheme = theme;

    this.document.documentElement.setAttribute(
      'data-theme',
      theme
    );

    localStorage.setItem(
      this.storageKey,
      theme
    );
  }

  toggleTheme(): void {

    this.setTheme(
      this.currentTheme === 'light' ? 'dark' : 'light'
    );
  }

  get theme(): ThemeMode {
    return this.currentTheme;
  }
}
