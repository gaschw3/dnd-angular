import { Component, forwardRef, input, signal } from '@angular/core';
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
    <div class="lore-spoiler" [class.is-open]="open()">
      <button type="button" class="lore-spoiler-trigger" [attr.aria-expanded]="open()" (click)="open.set(!open())">
        <fa-icon class="lore-spoiler-chevron" [icon]="faChevronDown" aria-hidden="true" />
        <span [innerHtml]="(widget().attrs['label'] || 'Reveal Hidden Lore') | richText"></span>
      </button>
      @if (open()) {
        <div class="lore-spoiler-body">
          <app-lore-blocks [blocks]="widget().body" [nested]="true" />
        </div>
      }
    </div>
  `,
  styleUrls: ['./spoiler.component.scss']
})
export class LoreSpoilerComponent {
  readonly widget = input.required<LoreWidget>();
  readonly open = signal(false);

  readonly faChevronDown = faChevronDown;
}
