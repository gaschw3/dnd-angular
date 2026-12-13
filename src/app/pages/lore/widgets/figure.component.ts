import { Component, computed, inject, input } from '@angular/core';
import { faExpand } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreLightbox } from '../lore-lightbox';

// :::figure{src="./x.png" alt="…" align="…" frame="…"} with the caption inside, or an image on its own line
//   align: left, right, center, wide, full, or alternate to switch sides each time
//   frame: bevel, plate, parchment, engraving, clean
@Component({
  selector: 'app-lore-figure',
  imports: [IconComponent, RichTextPipe],
  template: `
    @let attrs = widget().attrs;
    <figure [class]="'lore-figure lore-align-' + (attrs['align'] || 'center') + ' lore-frame-' + (attrs['frame'] || 'bevel')">
      <button
        type="button"
        class="lore-figure-trigger"
        [attr.aria-label]="'Enlarge image: ' + (attrs['alt'] || 'illustration')"
        (click)="enlarge()"
      >
        <img
          [src]="attrs['src']"
          [alt]="attrs['alt'] || ''"
          [attr.width]="attrs['width']"
          [attr.height]="attrs['height']"
          loading="lazy"
        />
        <span class="lore-figure-zoom" aria-hidden="true">
          <fa-icon [icon]="faExpand" />
        </span>
      </button>
      @if (caption()) {
        <figcaption class="lore-figcaption" [innerHtml]="caption() | richText"></figcaption>
      }
    </figure>
  `,
  styleUrls: ['./figure.component.scss']
})
export class LoreFigureComponent {
  readonly widget = input.required<LoreWidget>();

  readonly faExpand = faExpand;

  private readonly lightbox = inject(LoreLightbox);

  // a caption is one line, so it doesn't need the <p> around it
  readonly caption = computed(() => {
    const [text] = this.widget().body;
    return text?.type === 'html' ? text.html.replace(/^<p>|<\/p>$/g, '') : '';
  });

  enlarge(): void {
    const { src, alt = '' } = this.widget().attrs;
    this.lightbox.image.set({ src, alt, caption: this.caption() });
  }
}
