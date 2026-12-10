import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const SITE_TITLE = 'EotCC 5e';

export function pageTitle(name: string): string {
  return `${name} - ${SITE_TITLE}`;
}

// appends the site title to every route's static title
@Injectable({ providedIn: 'root' })
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const title = this.buildTitle(snapshot);
    if (title !== undefined) {
      this.title.setTitle(pageTitle(title));
    }
  }
}

// keeps the URL so a refresh retries
export function showServerError(router: Router): void {
  router.navigate(['/500'], { skipLocationChange: true });
}
