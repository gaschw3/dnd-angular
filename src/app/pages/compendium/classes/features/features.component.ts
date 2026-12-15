import { Component, ElementRef, effect, input, signal, viewChildren } from '@angular/core';
import { ClassFeature } from 'src/app/models/dnd-class';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';

@Component({
  imports: [RichTextPipe, ChangeBadgeComponent, EntryRendererComponent],
  selector: 'app-features',
  templateUrl: './features.component.html',
  styleUrls: ['./features.component.scss']
})
export class FeaturesComponent {
  readonly features = input<ClassFeature[]>([]);
  readonly currActive = signal<string>('');
  private readonly featureEls = viewChildren<ElementRef<HTMLElement>>('featureEl');

  constructor() {
    effect(onCleanup => {
      const elements = this.featureEls()
        .map(ref => ref.nativeElement)
        .filter(el => el.id && !el.classList.contains('subsubclass'));

      if (!elements.length) {
        this.currActive.set('');
        return;
      }

      if (typeof IntersectionObserver === 'undefined') {
        this.currActive.set(elements[0].id);
        return;
      }

      // Root starts 115px below the viewport top (clearing the sticky navbar), so the first
      // intersecting section in DOM order is the one currently being read.
      const visible = new Set<string>();
      const observer = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            const id = entry.target.id;
            if (entry.isIntersecting) {
              visible.add(id);
            } else {
              visible.delete(id);
            }
          }
          const active = elements.find(el => visible.has(el.id))?.id;
          if (active && this.currActive() !== active) {
            this.currActive.set(active);
          }
        },
        { rootMargin: '-115px 0px 0px 0px', threshold: 0 }
      );

      for (const el of elements) {
        observer.observe(el);
      }
      onCleanup(() => observer.disconnect());
    });
  }
}
