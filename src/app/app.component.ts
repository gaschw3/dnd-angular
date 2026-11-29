import { Component, HostListener, Injector, afterNextRender, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ViewportScroller } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter } from 'rxjs/operators';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faGear, faSearch, faThumbtack } from '@fortawesome/free-solid-svg-icons';
import { faSuperpowers } from '@fortawesome/free-brands-svg-icons';
import { ParticlesComponent } from './controllers/particles/particles.component';
import { ScrollTopComponent } from './shared/scroll-top/scroll-top.component';
import { QuickSearchComponent } from './shared/quick-search/quick-search.component';
import { BookmarksTrayComponent } from './shared/bookmarks-tray/bookmarks-tray.component';
import { BookmarksService } from './shared/services/bookmarks.service';

// defined by the inline GA snippet in index.html
declare const gtag: ((command: 'config', id: string, params: { page_path: string }) => void) | undefined;
const GA_MEASUREMENT_ID = 'G-BKMXZP7BG0';

const THEME_KEY = 'theme';
const PARTICLES_KEY = 'particles';
const DEFAULT_THEME = 'forest';

@Component({
  imports: [
    FormsModule,
    RouterModule,
    FaIconComponent,
    ParticlesComponent,
    ScrollTopComponent,
    QuickSearchComponent,
    BookmarksTrayComponent
  ],
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent {
  readonly faSearch = faSearch;
  readonly faThumbtack = faThumbtack;
  readonly faGear = faGear;
  readonly faSuperpowers = faSuperpowers;

  isNavbarCollapsed = true;
  openDropdown: string | null = null;
  particles = this.getStoredParticles();
  theme = this.getStoredTheme();

  readonly quickSearch = viewChild(QuickSearchComponent);

  private router = inject(Router);
  public bookmarks = inject(BookmarksService);
  private viewportScroller = inject(ViewportScroller);
  private injector = inject(Injector);
  private lastSection = '';

  constructor() {
    this.viewportScroller.setOffset([0, 80]);
    const navEndEvent$ = this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      takeUntilDestroyed()
    );
    navEndEvent$.subscribe((e: NavigationEnd) => {
      this.isNavbarCollapsed = true;
      this.openDropdown = null;
      const nextSection = e.urlAfterRedirects.split('?')[0].split('#')[0].split('/')[1] || '';
      if (nextSection !== this.lastSection && !e.urlAfterRedirects.includes('#')) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      this.lastSection = nextSection;
      if (typeof gtag !== 'undefined') {
        gtag('config', GA_MEASUREMENT_ID, { page_path: e.urlAfterRedirects });
      }
      this.syncPhyrexianHeadings();
    });
  }

  toggleNavbar(): void {
    this.isNavbarCollapsed = !this.isNavbarCollapsed;
  }

  openQuickSearch(): void {
    this.closeMenus();
    this.quickSearch()?.open();
  }

  toggleBookmarks(): void {
    this.closeMenus();
    this.bookmarks.toggleOpen();
  }

  toggleDropdown(name: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.openDropdown = this.openDropdown === name ? null : name;
  }

  closeMenus(): void {
    this.openDropdown = null;
    this.isNavbarCollapsed = true;
  }

  //hijack internal-link clicks to preserve navigation stats and avoid reloads
  @HostListener('click', ['$event'])
  onInternalLinkClick(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a.internal-link') as HTMLAnchorElement | null;
    if (!anchor) {
      return;
    }
    const href = anchor.getAttribute('href');
    if (href?.startsWith('./')) {
      event.preventDefault();
      this.router.navigateByUrl(href.slice(1));
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.openDropdown = null;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.openDropdown = null;
    this.isNavbarCollapsed = true;
  }

  private getStoredTheme(): string {
    return readSetting(THEME_KEY) || DEFAULT_THEME;
  }

  private getStoredParticles(): boolean {
    return readSetting(PARTICLES_KEY) === 'true';
  }

  changeTheme(): void {
    writeSetting(THEME_KEY, this.theme);
    this.syncPhyrexianHeadings();
  }

  // the Worldbreaker theme re-renders page headings from data-phy
  private syncPhyrexianHeadings(): void {
    if (this.theme !== 'end') {
      return;
    }
    afterNextRender(
      () => {
        document.querySelectorAll<HTMLElement>('main#main-content h1').forEach(el => {
          const text = el.textContent?.trim();
          if (text) {
            el.dataset['phy'] = text;
          }
        });
      },
      { injector: this.injector }
    );
  }

  changeParticles(): void {
    writeSetting(PARTICLES_KEY, String(this.particles));
  }
}

// localStorage can throw (privacy modes, blocked storage); settings then just last for the session.
function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}
