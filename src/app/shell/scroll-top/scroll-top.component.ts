import { Component, ElementRef, effect, signal, viewChild } from '@angular/core';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faChevronUp } from '@fortawesome/free-solid-svg-icons';

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';

@Component({
  selector: 'app-scroll-top',
  imports: [IconComponent],
  template: `
    <div #sentinel class="scrolltop-sentinel" aria-hidden="true"></div>
    @if (visible()) {
      <button
        type="button"
        class="scrolltop-button"
        (click)="scrollToTop()"
        aria-label="Scroll to top"
        title="Back to top"
        >
        <fa-icon [icon]="faChevronUp" aria-hidden="true" />
      </button>
    }
    `,
  styleUrls: ['./scroll-top.component.scss']
})
export class ScrollTopComponent {
  readonly faChevronUp = faChevronUp;
  readonly visible = signal(window.scrollY > 300);
  private readonly sentinel = viewChild.required<ElementRef<HTMLElement>>('sentinel');

  constructor() {
    effect(onCleanup => {
      if (typeof IntersectionObserver === 'undefined') {
        return;
      }
      const observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        if (entry) {
          this.visible.set(!entry.isIntersecting);
        }
      });
      observer.observe(this.sentinel().nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  }
}
