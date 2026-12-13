import { Component, computed, forwardRef, input } from '@angular/core';
import { faBookOpen, faScroll } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::callout{tone="warning" title="…"}, or > [!warning] Title
//   tone: warning, secret, myth, and quote have their own look, anything else gets the default
@Component({
  selector: 'app-lore-callout',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <aside [class]="'lore-callout lore-callout-' + tone()">
      @if (attrs['title']) {
        <div class="lore-callout-title">
          <fa-icon [icon]="tone() === 'myth' ? faScroll : faBookOpen" aria-hidden="true" />
          <span [innerHtml]="attrs['title'] | richText"></span>
        </div>
      }
      <app-lore-blocks [blocks]="widget().body" [nested]="true" />
    </aside>
  `,
  styleUrls: ['./callout.component.scss']
})
export class LoreCalloutComponent {
  readonly widget = input.required<LoreWidget>();
  readonly tone = computed(() => this.widget().attrs['tone'] || 'lore');

  readonly faBookOpen = faBookOpen;
  readonly faScroll = faScroll;
}
