import { Component, ElementRef, inject, input } from '@angular/core';

import { LoreBlock } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { LoreCalloutComponent } from '../widgets/callout.component';
import { LoreCensorComponent } from '../widgets/censor.component';
import { LoreFigureComponent } from '../widgets/figure.component';
import { LoreLetterComponent } from '../widgets/letter.component';
import { LoreMapInsetComponent } from '../widgets/map-inset.component';
import { LorePietyComponent } from '../widgets/piety.component';
import { LoreQuoteComponent } from '../widgets/quote.component';
import { LoreRollTableComponent } from '../widgets/roll-table.component';
import { LoreSpoilerComponent } from '../widgets/spoiler.component';
import { LoreTabsComponent } from '../widgets/tabs.component';

// Renders an article's blocks: compiled Markdown as HTML, and each :::widget with its component.
// Widgets show their body with a nested copy of this component, importing it through forwardRef
// because the two files import each other.
@Component({
  selector: 'app-lore-blocks',
  imports: [
    RichTextPipe,
    LoreCalloutComponent,
    LoreCensorComponent,
    LoreFigureComponent,
    LoreLetterComponent,
    LoreMapInsetComponent,
    LorePietyComponent,
    LoreQuoteComponent,
    LoreRollTableComponent,
    LoreSpoilerComponent,
    LoreTabsComponent
  ],
  templateUrl: './lore-blocks.component.html',
  host: {
    '(click)': 'onInlineClick($event)',
    '(keydown.enter)': 'onInlineKey($event)',
    '(keydown.space)': 'onInlineKey($event)'
  }
})
export class LoreBlocksComponent {
  readonly blocks = input.required<readonly LoreBlock[]>();
  readonly nested = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Redactions and note markers are plain HTML, so the outermost renderer handles them for the whole article
  onInlineClick(event: Event): void {
    if (this.nested()) {
      return;
    }
    const target = event.target as HTMLElement;
    target.closest('.lore-redacted-inline')?.classList.toggle('is-revealed');

    const number = target.closest('.lore-sidenote-ref, .lore-sidenote')?.getAttribute('value');
    if (number) {
      for (const note of this.host.querySelectorAll('.lore-sidenote')) {
        note.classList.toggle('is-active', note.getAttribute('value') === number && !note.classList.contains('is-active'));
      }
    }
  }

  onInlineKey(event: Event): void {
    if ((event.target as HTMLElement).matches('.lore-redacted-inline, .lore-sidenote-ref')) {
      event.preventDefault();
      this.onInlineClick(event);
    }
  }
}
