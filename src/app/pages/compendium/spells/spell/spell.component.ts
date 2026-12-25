import { Component, Injector, computed, inject, input } from '@angular/core';
import { faCoins, faFeatherPointed, faFireFlameCurved } from '@fortawesome/free-solid-svg-icons';
import { RouterLink } from '@angular/router';
import { Spell } from 'src/app/models/spell';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { isCastable } from 'src/app/effects/eggs/castable-spells';
import { NO_SUCH_SPELL } from '../invented-spells';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { ordinal } from 'src/app/shared/helpers/format.utils';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent, IconComponent, RichTextPipe, RouterLink],
  selector: 'app-spell',
  templateUrl: './spell.component.html',
  styleUrls: ['./spell.component.scss']
})
export class SpellComponent {
  readonly spell = input.required<Spell>();
  readonly faCoins = faCoins;
  readonly faFeatherPointed = faFeatherPointed;
  readonly faFireFlameCurved = faFireFlameCurved;
  private readonly injector = inject(Injector);

  // has an easter-egg effect; marked with a faint feather beside the name
  readonly castable = computed(() => isCastable(this.spell().id) || this.spell().id === NO_SUCH_SPELL);

  readonly schoolKey = computed(() => (this.spell().school?.name || '').toLowerCase());

  // "3rd Level, Abjuration"
  readonly subtitle = computed(() => {
    const { level, ritual, school } = this.spell();
    const rank = Number(level) === 0 ? 'Cantrip' : `${ordinal(Number(level))} Level`;
    return [ritual ? `${rank} (Ritual)` : rank, school?.name].filter(Boolean).join(', ');
  });

  readonly castingTimeLabel = computed(() => {
    const s = this.spell();
    const base = (s.time || '').trim();
    return s.ritual ? `${base} or ritual` : base;
  });

  // easter egg: clicking a castable spell's name (or feather) 'casts' in the app
  onHeaderClick(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    // ignore if some of the name is selected
    if (!this.castable() || !target?.closest('.detail-header-title, .spell-cast-mark') || window.getSelection()?.toString()) {
      return;
    }
    const spell = this.spell();
    import('src/app/effects/eggs/spell-effects')
      .then(eggs =>
        spell.id === NO_SUCH_SPELL
          ? eggs.castInventedSpell(spell.school?.name.toLowerCase() ?? '', spell.damageTypes[0]?.toLowerCase() ?? '', target)
          : eggs.castSpell(spell.id, this.injector, target)
      )
      .catch(() => undefined);
  }
}
