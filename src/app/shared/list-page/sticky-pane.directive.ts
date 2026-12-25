import { DestroyRef, Directive, ElementRef, Injector, afterNextRender, effect, inject, input } from '@angular/core';

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';

const PANE_TOP_PX = 70; // clears the navbar; matches .display-sticky-pane
const PANE_BOTTOM_PX = 15;
const STICKY_QUERY = '(min-width: 1200px)'; // matches .display-sticky-pane

// Limits a pane's sticky offset: one taller than the window can ride up with the page until its bottom shows.
export function clampPaneTop(top: number, paneHeight: number, windowHeight: number): number {
  const lowest = Math.min(PANE_TOP_PX, windowHeight - paneHeight - PANE_BOTTOM_PX);
  return Math.max(lowest, Math.min(PANE_TOP_PX, top));
}

// Keeps a table and the card beside it in view using only the page's own scrolling, however long either is.
// The card's pane takes the open entry, so a newly opened card starts from its top.
@Directive({ selector: '[appStickyPane]', host: { class: 'display-sticky-pane' } })
export class StickyPaneDirective {
  readonly entry = input<unknown>(undefined, { alias: 'appStickyPane' });

  private readonly pane = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly stickyQuery = window.matchMedia?.(STICKY_QUERY);
  private top = PANE_TOP_PX;
  private lastScrollY = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.lastScrollY = window.scrollY;
      const onScroll = () => {
        const delta = window.scrollY - this.lastScrollY;
        this.lastScrollY = window.scrollY;
        this.place(this.top - delta);
      };
      const observer = new ResizeObserver(() => this.place(this.top));
      observer.observe(this.pane);
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
      });
    });

    effect(() => {
      if (this.entry()) {
        afterNextRender(() => this.showTop(), { injector: this.injector });
      }
    });
  }

  private place(top: number): void {
    if (!this.stickyQuery?.matches) {
      return;
    }
    this.top = clampPaneTop(top, this.pane.offsetHeight, window.innerHeight);
    this.pane.style.top = `${this.top}px`;
  }

  private showTop(): void {
    this.lastScrollY = window.scrollY; // scrolling from before the card opened no longer counts
    this.top = PANE_TOP_PX;
    // stacked layouts scroll to the card themselves (scrollToEntry in list-detail.ts)
    if (!this.stickyQuery?.matches) {
      return;
    }
    this.place(this.top);
    // a card longer than the table has no room to slide down to the reader, so go up to it
    const above = this.pane.getBoundingClientRect().top - PANE_TOP_PX;
    if (above < -1) {
      window.scrollBy({ top: above, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    }
  }
}
