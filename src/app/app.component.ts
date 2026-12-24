import { ViewportScroller } from '@angular/common';
import { Component, HostListener, Injector, afterNextRender, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter } from 'rxjs/operators';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faBook, faGear, faSearch, faThumbtack } from '@fortawesome/free-solid-svg-icons';
import { faSuperpowers } from '@fortawesome/free-brands-svg-icons';

import { ParticlesComponent } from './effects/particles/particles.component';
import { BookmarksTrayComponent } from './shell/bookmarks-tray/bookmarks-tray.component';
import { BookshelfComponent } from './effects/eggs/bookshelf/bookshelf.component';
import { DiceTrayComponent } from './shell/dice-tray/dice-tray.component';
import { HoverCardComponent } from './shell/hover-card/hover-card.component';
import { QuickSearchComponent } from './shell/quick-search/quick-search.component';
import { QuickSearchService } from './shell/quick-search/quick-search.service';
import { ScrollTopComponent } from './shell/scroll-top/scroll-top.component';
import { BookmarksService } from './shared/services/bookmarks.service';
import { ThemeService } from './shared/services/theme.service';
import { UpdateBannerComponent } from './shell/update-banner/update-banner.component';

// index.html only sets gtag up on the live site
declare const gtag: ((command: 'event', name: 'page_view', params: { page_path: string; page_location: string }) => void) | undefined;

const SWORN_HOUSES = 8;

@Component({
  imports: [
    RouterModule,
    IconComponent,
    ParticlesComponent,
    ScrollTopComponent,
    QuickSearchComponent,
    BookmarksTrayComponent,
    DiceTrayComponent,
    HoverCardComponent,
    BookshelfComponent,
    UpdateBannerComponent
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
  readonly faBook = faBook;

  readonly isNavbarCollapsed = signal(true);
  readonly openDropdown = signal<string | null>(null);
  readonly themeService = inject(ThemeService);
  readonly particles = this.themeService.particles;
  readonly theme = this.themeService.theme;
  // Aldovia's gold navbar and Arkhos's clay one take dark text and a dark menu icon
  readonly lightNavbar = this.themeService.lightNavbar;
  readonly hasParticles = this.themeService.hasParticles;
  // whether pages paint themselves in as they open (Arkhos's Occultum); set by the first navigation with Occultum on
  readonly paintPages = this.themeService.paintPages;
  // the current route fills the window (route data fullBleed), so Occultum and the theme's side decorations stay off it
  readonly fullBleedPage = signal(false);
  // the page has its own search bar (route data hideNavSearch), so the navbar's would just repeat it; Ctrl+G still works
  readonly hideNavSearch = signal(false);
  // which sworn house hangs its banner beside the royal one in Aldovia (1-8); a different one after every navigation
  readonly swornHouse = signal(1 + Math.floor(Math.random() * SWORN_HOUSES));

  // hover previews are useless on touch screens, so don't load them
  readonly canHover = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  public quickSearch = inject(QuickSearchService);
  private router = inject(Router);
  private viewportScroller = inject(ViewportScroller);
  public bookmarks = inject(BookmarksService);
  private injector = inject(Injector);
  private lastSection = '';
  private lastPath: string | null = null;

  constructor() {
    // clear the sticky navbar and any theme overhang (e.g. Arkhos's meander rim) on fragment scrolls
    this.viewportScroller.setOffset(() => {
      const nav = document.querySelector<HTMLElement>('nav.navbar');
      const container = document.querySelector<HTMLElement>('.theme-container');
      const measuredNav = nav?.getBoundingClientRect().height ?? 0;
      const navHeight = measuredNav > 0 ? Math.min(measuredNav, 80) : 56;
      const overhang = container ? parseFloat(getComputedStyle(container).getPropertyValue('--theme-nav-overhang')) || 0 : 0;
      return [0, Math.round(navHeight + overhang + 16)];
    });

    // keep the active theme class on <html> so :root variables, body background, and overlays inherit it directly
    effect(() => {
      const nextClass = `theme-${this.theme()}`;
      const root = document.documentElement.classList;
      for (const cls of Array.from(root)) {
        if (cls.startsWith('theme-') && cls !== nextClass) {
          root.remove(cls);
        }
      }
      root.add(nextClass);
      this.syncPhyrexianHeadings();
    });

    this.router.events
      .pipe(
        filter(e => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(e => {
        // query-param or fragment updates on the same path (filters, sorting) aren't page changes
        const nextPath = e.urlAfterRedirects.split('?')[0].split('#')[0];
        if (nextPath === this.lastPath) {
          return;
        }
        this.lastPath = nextPath;

        this.closeMenus();
        this.fullBleedPage.set(this.routeData()['fullBleed'] === true);
        this.hideNavSearch.set(this.routeData()['hideNavSearch'] === true);
        const nextSection = nextPath.split('/')[1] || '';
        if (nextSection !== this.lastSection && !e.urlAfterRedirects.includes('#')) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        // the first page keeps the house it started with, so it isn't fetched and then swapped straight away
        if (this.theme() === 'royal' && e.id > 1) {
          this.swornHouse.update(h => 1 + ((h + Math.floor(Math.random() * (SWORN_HOUSES - 1))) % SWORN_HOUSES));
        }
        this.lastSection = nextSection;
        // Arkhos paints each page in as it opens (the first load included), but only once Occultum is on for a
        // navigation, so turning Occultum on doesn't wipe the page that's already showing
        if (this.particles()) {
          this.paintPages.set(true);
        }
        if (typeof gtag !== 'undefined') {
          //track pageviews after the first load
          gtag('event', 'page_view', { page_path: e.urlAfterRedirects, page_location: location.href });
        }
        this.syncPhyrexianHeadings();
      });
  }

  // data of the deepest active route
  private routeData(): Record<string, unknown> {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) {
      route = route.firstChild;
    }
    return route.data;
  }

  toggleNavbar(): void {
    this.isNavbarCollapsed.update(collapsed => !collapsed);
  }

  openQuickSearch(): void {
    this.closeMenus();
    this.quickSearch.open();
  }

  toggleBookmarks(): void {
    this.closeMenus();
    this.bookmarks.toggleOpen();
  }

  toggleDropdown(name: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.openDropdown.update(open => (open === name ? null : name));
  }

  // only the hamburger menu folds up on a portal pick; desktop keeps the dropdown open to try themes in a row
  private closeMobileMenu(): void {
    if (!this.isNavbarCollapsed()) {
      this.closeMenus();
    }
  }

  closeMenus(): void {
    this.openDropdown.set(null);
    this.isNavbarCollapsed.set(true);
  }

  // hijack internal-link clicks to preserve navigation stats and avoid reloads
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

  // lives here rather than in the search dialog, which isn't loaded until idle or first use
  @HostListener('document:keydown', ['$event'])
  onShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'g') {
      event.preventDefault();
      this.closeMenus();
      this.quickSearch.toggle();
    }
  }

  // a click anywhere outside the navbar also folds up the mobile hamburger menu
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    this.openDropdown.set(null);
    if (!(event.target as HTMLElement | null)?.closest('nav.navbar')) {
      this.isNavbarCollapsed.set(true);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeMenus();
  }

  setTheme(theme: string): void {
    this.themeService.setTheme(theme);
    this.closeMobileMenu();
  }

  setParticles(enabled: boolean): void {
    this.themeService.setParticles(enabled);
    this.closeMobileMenu();
  }

  // the Worldbreaker theme re-renders page headings from data-phy
  private syncPhyrexianHeadings(): void {
    if (this.theme() !== 'end') {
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
}
