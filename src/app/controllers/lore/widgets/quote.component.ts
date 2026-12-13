import { Component, forwardRef, input } from '@angular/core';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::quote{by="Marishka" source="Fleeting Fox Caravan"}, both optional, or > [!quote] Marishka
@Component({
  selector: 'app-lore-quote',
  imports: [RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <blockquote class="lore-quote">
      <app-lore-blocks [blocks]="widget().body" [nested]="true" />
      @if (attrs['by'] || attrs['source']) {
        <footer class="lore-quote-attrib">
          @if (attrs['by']) {
            <span [innerHtml]="attrs['by'] | richText"></span>
          }
          @if (attrs['by'] && attrs['source']) {
            <span aria-hidden="true"> · </span>
          }
          @if (attrs['source']) {
            <cite [innerHtml]="attrs['source'] | richText"></cite>
          }
        </footer>
      }
    </blockquote>
  `,
  styleUrls: ['./quote.component.scss']
})
export class LoreQuoteComponent {
  readonly widget = input.required<LoreWidget>();
}
