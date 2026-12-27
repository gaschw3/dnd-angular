import { Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { faShuffle, faXmark } from '@fortawesome/free-solid-svg-icons';

import { SPELL_BUCKETS, SpellBucket, plainText } from 'src/app/models/monster-creator';
import { Spell } from 'src/app/models/spell';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MonsterCreatorStore } from '../monster-creator.store';
import { SpellSearchComponent } from '../spell-search/spell-search.component';

@Component({
  imports: [IconComponent, SpellSearchComponent],
  selector: 'app-monster-spells',
  templateUrl: './monster-spells.component.html',
  styleUrls: ['./monster-spells.component.scss']
})
export class MonsterSpellsComponent {
  readonly faShuffle = faShuffle;
  readonly faXmark = faXmark;
  readonly spellBuckets = SPELL_BUCKETS;
  readonly plainText = plainText;

  private readonly data = inject(DndDataService);
  private readonly destroyRef = inject(DestroyRef);
  readonly store = inject(MonsterCreatorStore);

  readonly allSpells = signal<Spell[]>([]);
  readonly query = signal('');
  readonly bucket = signal<SpellBucket>('1/day each');
  private spellsLoaded = false;

  private readonly spellSearch = viewChild(SpellSearchComponent);

  loadAllSpells(): void {
    if (this.spellsLoaded) {
      return;
    }
    this.spellsLoaded = true;
    this.data
      .getSpells()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: spells => this.allSpells.set(spells.filter(spell => !spell.hidden).sort((a, b) => a.name.localeCompare(b.name))),
        error: () => {
          this.spellsLoaded = false;
        }
      });
  }

  onQueryChange(name: string): void {
    this.query.set(name);
    const match = this.allSpells().find(spell => spell.name.toLowerCase() === name.trim().toLowerCase());
    if (match) {
      this.bucket.set(match.level === '0' ? 'At will' : '1/day each');
    }
  }

  setBucket(value: string): void {
    this.bucket.set(value as SpellBucket);
  }

  addCustomSpell(): void {
    const typed = this.query().trim();
    if (!typed) {
      return;
    }
    // normalize casing when it matches a known spell
    const match = this.allSpells().find(spell => spell.name.toLowerCase() === typed.toLowerCase());
    this.store.addCustomSpell(match?.name ?? typed, this.bucket());
    this.query.set('');
    this.bucket.set('1/day each');
    this.spellSearch()?.close();
  }
}
