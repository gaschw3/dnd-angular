import { Component, forwardRef, input } from '@angular/core';
import { faChevronDown } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::spoiler{label="…"}, folded until clicked
@Component({
  selector: 'app-lore-spoiler',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    <details class="lore-spoiler">
      <summary class="lore-spoiler-trigger">
        <fa-icon class="lore-spoiler-chevron" [icon]="faChevronDown" aria-hidden="true" />
        <span [innerHtml]="(widget().attrs['label'] || 'Reveal Hidden Lore') | richText"></span>
      </summary>
      <div class="lore-spoiler-body">
        <app-lore-blocks [blocks]="widget().body" [nested]="true" />
      </div>
    </details>
  `,
  styleUrls: ['./spoiler.component.scss']
})
export class LoreSpoilerComponent {
  readonly widget = input.required<LoreWidget>();
  readonly faChevronDown = faChevronDown;
}
