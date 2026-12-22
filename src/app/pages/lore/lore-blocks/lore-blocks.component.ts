import { Component, ElementRef, inject, input, output } from '@angular/core';

import { LoreBlock } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { LoreCalloutComponent } from '../widgets/callout.component';
import { LoreCensorComponent } from '../widgets/censor.component';
import { LoreFigureComponent } from '../widgets/figure.component';
import { LoreFlameTestComponent } from '../widgets/flame-test.component';
import { LoreHeptagramComponent } from '../widgets/heptagram.component';
import { LoreKoanComponent } from '../widgets/koan.component';
import { LoreLetterComponent } from '../widgets/letter.component';
import { LoreMapInsetComponent } from '../widgets/map-inset.component';
import { LorePietyComponent } from '../widgets/piety.component';
import { LorePlanesComponent } from '../widgets/planes.component';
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
    LoreFlameTestComponent,
    LoreHeptagramComponent,
    LoreKoanComponent,
    LoreLetterComponent,
    LoreMapInsetComponent,
    LorePietyComponent,
    LorePlanesComponent,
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
  readonly noteSelected = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Redactions and note markers are plain HTML, so the outermost renderer handles them for the whole article
  onInlineClick(event: Event): void {
    if (this.nested()) {
      return;
    }
    const target = event.target as HTMLElement;
    const redacted = target.closest('.lore-redacted-inline');
    if (redacted) {
      redacted.classList.toggle('is-revealed');
      return;
    }

    const ref = target.closest<HTMLElement>('.lore-sidenote-ref');
    if (ref) {
      const number = ref.getAttribute('value');
      if (number) {
        this.noteSelected.emit(number);
        this.jumpToNote(number, '.lore-sidenote');
      }
      return;
    }

    // Let links inside a footnote navigate normally instead of jumping back to the callout
    if (target.closest('a')) {
      return;
    }

    const note = target.closest<HTMLElement>('.lore-sidenote');
    if (note) {
      this.jumpToNote(note.getAttribute('value'), '.lore-sidenote-ref');
    }
  }

  onInlineKey(event: Event): void {
    if ((event.target as HTMLElement).matches('.lore-redacted-inline, .lore-sidenote-ref, .lore-sidenote')) {
      event.preventDefault();
      this.onInlineClick(event);
    }
  }

  private jumpToNote(number: string | null, selector: '.lore-sidenote' | '.lore-sidenote-ref'): void {
    if (!number) {
      return;
    }
    const destination = this.host.querySelector<HTMLElement>(`${selector}[value="${number}"]`);
    if (!destination) {
      return;
    }
    for (const el of this.host.querySelectorAll('.lore-sidenote.is-active, .lore-sidenote-ref.is-active')) {
      el.classList.remove('is-active');
    }
    destination.classList.add('is-active');
    destination.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }
}
