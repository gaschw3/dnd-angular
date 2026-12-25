import { Component, forwardRef, input, signal } from '@angular/core';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { TabListDirective, uniqueTabsId } from 'src/app/shared/tab-list/tab-list.directive';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::tabs, one tab per "== Title"
@Component({
  selector: 'app-lore-tabs',
  imports: [RichTextPipe, TabListDirective, forwardRef(() => LoreBlocksComponent)],
  template: `
    <section class="lore-tabs">
      <div class="lore-tab-list" appTabList>
        @for (tab of widget().sections; track $index) {
          <button
            type="button"
            role="tab"
            class="lore-tab"
            [class.is-active]="active() === $index"
            [attr.aria-selected]="active() === $index"
            [id]="tabsId + '-' + $index"
            [attr.aria-controls]="tabsId + '-panel'"
            [tabindex]="active() === $index ? 0 : -1"
            [innerHtml]="tab.titles[0] | richText"
            (click)="active.set($index)"
          ></button>
        }
      </div>
      @if (widget().sections[active()]; as tab) {
        <div class="lore-tab-panel" role="tabpanel" [id]="tabsId + '-panel'" [attr.aria-labelledby]="tabsId + '-' + active()">
          <app-lore-blocks [blocks]="tab.body" [nested]="true" />
        </div>
      }
    </section>
  `,
  styleUrls: ['./tabs.component.scss']
})
export class LoreTabsComponent {
  readonly widget = input.required<LoreWidget>();
  readonly active = signal(0);
  readonly tabsId = uniqueTabsId();
}
