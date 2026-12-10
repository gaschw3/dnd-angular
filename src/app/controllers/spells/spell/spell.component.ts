import { Component, computed, input } from '@angular/core';
import { Spell } from 'src/app/models/spell';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { ordinal } from 'src/app/shared/helpers/format.utils';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent, RichTextPipe],
  selector: 'app-spell',
  templateUrl: './spell.component.html',
  styleUrls: ['./spell.component.scss']
})
export class SpellComponent {
  readonly spell = input.required<Spell>();

  readonly schoolKey = computed(() => (this.spell().school?.name || '').toLowerCase());

  readonly levelLabel = computed(() => {
    const s = this.spell();
    const level = Number(s.level);
    const base = level === 0 ? 'Cantrip' : ordinal(level);
    return s.ritual ? `${base} (Ritual)` : base;
  });

  readonly castingTimeLabel = computed(() => {
    const s = this.spell();
    const base = (s.time || '').trim();
    return s.ritual ? `${base} or ritual` : base;
  });
}
