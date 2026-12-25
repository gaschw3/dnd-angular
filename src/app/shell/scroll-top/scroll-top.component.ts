import { Component, ElementRef, effect, signal, viewChild } from '@angular/core';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faChevronUp } from '@fortawesome/free-solid-svg-icons';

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
  styles: [`
    .scrolltop-sentinel {
      position: absolute;
      top: 0;
      left: 0;
      width: 1px;
      height: 300px;
      pointer-events: none;
    }
    .scrolltop-button {
      position: fixed;
      right: 1.25rem;
      bottom: 1.25rem;
      z-index: var(--z-tray);
      width: 3rem;
      height: 3rem;
      border-radius: 50%;
      border: none;
      background-color: var(--theme-primary);
      color: var(--theme-on-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
      transition: transform 0.15s ease, opacity 0.2s ease;
    }
    .scrolltop-button:hover {
      transform: translateY(-2px);
    }
  `]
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
