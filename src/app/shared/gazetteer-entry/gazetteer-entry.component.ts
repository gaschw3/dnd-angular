import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BRIEF_FACTS, GazetteerEntry } from 'src/app/models/gazetteer';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';

// a place's lore: 'brief' is the summary and first few facts (place card, previews), 'full' is all of it
@Component({
  imports: [EntryRendererComponent, RichTextPipe],
  selector: 'app-gazetteer-entry',
  templateUrl: './gazetteer-entry.component.html',
  styleUrls: ['./gazetteer-entry.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GazetteerEntryComponent {
  readonly entry = input.required<GazetteerEntry>();
  readonly mode = input<'brief' | 'full'>('brief');

  readonly facts = computed(() => {
    const facts = Object.entries(this.entry().facts ?? {});
    return this.mode() === 'full' ? facts : facts.slice(0, BRIEF_FACTS);
  });
}
