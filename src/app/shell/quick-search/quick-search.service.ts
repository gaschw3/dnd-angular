import { Injectable, signal } from '@angular/core';

// The search dialog is deferred, so its open state lives here
// in case it gets triggered before everything has loaded.
@Injectable({ providedIn: 'root' })
export class QuickSearchService {
  readonly isOpen = signal(false);

  open(): void {
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  toggle(): void {
    this.isOpen.update(open => !open);
  }
}
