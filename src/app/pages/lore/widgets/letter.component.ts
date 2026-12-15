import { Component, computed, DestroyRef, forwardRef, inject, input, linkedSignal, signal } from '@angular/core';
import { faDAndD } from '@fortawesome/free-brands-svg-icons';
import { faCertificate } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::letter{from="…" to="…" date="…" signature="…" seal="red" sealed=true}
//   seal: red, orange, gold, green, blue, purple, black, white
//   sealed: starts folded with a wax seal that toggles the letter open and closed
@Component({
  selector: 'app-lore-letter',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <section
      [class]="'lore-letter lore-seal-' + (attrs['seal'] || 'red')"
      [class.is-open]="open()"
      [class.is-unfolding]="open() && interacted() && !closing()"
      [class.is-closing]="closing()"
    >
      @if (attrs['from'] || attrs['to'] || attrs['date'] || sealed()) {
        <header class="lore-letter-header">
          <div class="lore-envelope-meta">
            @if (attrs['to']) {
              <div class="lore-envelope-line">
                <span class="lore-envelope-label">To</span>
                <span [innerHtml]="attrs['to'] | richText"></span>
              </div>
            }
            @if (attrs['from']) {
              <div class="lore-envelope-line">
                <span class="lore-envelope-label">From</span>
                <span [innerHtml]="attrs['from'] | richText"></span>
              </div>
            }
            @if (attrs['date']) {
              <div class="lore-envelope-date" [innerHtml]="attrs['date'] | richText"></div>
            }
          </div>
          @if (sealed()) {
            <button
              type="button"
              class="lore-wax-seal"
              [class.is-broken]="open() && !closing()"
              [disabled]="closing()"
              [attr.title]="open() ? 'Refold letter' : 'Break the seal'"
              [attr.aria-label]="open() ? 'Refold letter' : 'Break wax seal to read letter'"
              [attr.aria-expanded]="open()"
              (click)="toggle()"
            >
              <fa-icon class="lore-wax" [icon]="faCertificate" aria-hidden="true" />
              <fa-icon class="lore-wax-stamp" [icon]="faDAndD" aria-hidden="true" />
            </button>
          }
        </header>
      }

      @if (open()) {
        <div class="lore-letter-fold-wrap" (animationend)="onFoldAnimationEnd($event)">
          <div class="lore-letter-fold-clip">
            <div class="lore-letter-fold">
              <div class="lore-letter-body">
                <app-lore-blocks [blocks]="widget().body" [nested]="true" />
              </div>
              @if (attrs['signature']) {
                <footer class="lore-letter-signature" [innerHtml]="attrs['signature'] | richText"></footer>
              }
            </div>
          </div>
        </div>
      }
    </section>
  `,
  styleUrls: ['./letter.component.scss']
})
export class LoreLetterComponent {
  readonly widget = input.required<LoreWidget>();
  readonly sealed = computed(() => this.widget().attrs['sealed'] === 'true');
  readonly open = linkedSignal(() => !this.sealed());
  readonly interacted = signal(false);
  readonly closing = signal(false);

  readonly faCertificate = faCertificate;
  readonly faDAndD = faDAndD;

  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => this.clearCloseTimer());
  }

  toggle(): void {
    if (this.open()) {
      this.refold();
    } else {
      this.unfold();
    }
  }

  unfold(): void {
    this.clearCloseTimer();
    this.closing.set(false);
    this.interacted.set(true);
    this.open.set(true);
  }

  refold(): void {
    if (this.closing()) {
      return;
    }
    this.interacted.set(true);
    // Close immediately when animations aren't active (reduced motion or headless DOM)
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const canAnimate = typeof Element !== 'undefined' && 'getAnimations' in Element.prototype;
    if (reduced || !canAnimate) {
      this.open.set(false);
      return;
    }
    this.closing.set(true);
    this.closeTimer = setTimeout(() => this.finishClose(), 650);
  }

  onFoldAnimationEnd(event: AnimationEvent): void {
    if (this.closing() && event.target === event.currentTarget) {
      this.finishClose();
    }
  }

  private finishClose(): void {
    this.clearCloseTimer();
    this.closing.set(false);
    this.open.set(false);
  }

  private clearCloseTimer(): void {
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }
}
