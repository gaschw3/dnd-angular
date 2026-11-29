import { CommonModule, TitleCasePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Monster, Spellcasting } from 'src/app/models/monster';
import { MonsterHelperService } from 'src/app/shared/helpers/monster/monster-helper.service';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { LinkmakerPipe } from 'src/app/pipes/linkmaker.pipe';
import { titlecaseExcept } from 'src/app/pipes/titlecase-except.pipe';
import { formatAbilityModifier } from 'src/app/shared/helpers/format.utils';

export interface StatBlockAbility {
  label: string;
  score: number;
  mod: string;
}

export interface SpellLevelRow {
  label: string;
  spells: string;
}

@Component({
  imports: [CommonModule, DetailHeaderComponent, EntryRendererComponent, LinkmakerPipe],
  selector: 'app-monster',
  templateUrl: './monster.component.html',
  styleUrls: ['./monster.component.scss']
})
export class MonsterComponent {
  readonly monster = input.required<Monster>();

  public monsterService = inject(MonsterHelperService);
  private titleCase = new TitleCasePipe();

  private failedTokenUrl = signal('');

  readonly tokenUrl = computed(() => {
    const m = this.monster();
    if (!m.hasToken && !m.token) {
      return '';
    }
    const source = (m.source || '').replace("PHB'24", 'XPHB');
    return `https://5e.tools/img/bestiary/tokens/${source}/${m.name}.webp`;
  });

  readonly showToken = computed(() => {
    const url = this.tokenUrl();
    return Boolean(url) && this.failedTokenUrl() !== url;
  });

  readonly tokenSizeClass = computed(() => {
    const primary = (this.monster().size || 'M').toUpperCase().split(',').pop()?.trim() || 'M';
    const valid = new Set(['T', 'S', 'M', 'L', 'H', 'G']);
    return `monster-token-${valid.has(primary) ? primary.toLowerCase() : 'm'}`;
  });

  readonly subtitleText = computed(() => {
    const m = this.monster();
    const size = this.titleCase.transform(this.monsterService.translateSize(m.size) || m.size);
    const type = titlecaseExcept(this.monsterService.getType(m.type) || '');
    const alignment = titlecaseExcept(this.monsterService.translateAlignment(m.alignment) || '');
    return `${size} ${type}${alignment ? ', ' + alignment : ''}`.trim();
  });

  readonly crText = computed(() => {
    const cr = this.monster().cr;
    if (!cr) {
      return '';
    }
    const xp = this.monsterService.getXpByCr(cr);
    return xp > 0 ? `${cr} (${xp.toLocaleString('en-US')} XP)` : cr;
  });

  readonly abilities = computed<StatBlockAbility[]>(() => {
    const m = this.monster();
    return [
      { label: 'STR', score: m.str, mod: formatAbilityModifier(m.str) },
      { label: 'DEX', score: m.dex, mod: formatAbilityModifier(m.dex) },
      { label: 'CON', score: m.con, mod: formatAbilityModifier(m.con) },
      { label: 'INT', score: m.int, mod: formatAbilityModifier(m.int) },
      { label: 'WIS', score: m.wis, mod: formatAbilityModifier(m.wis) },
      { label: 'CHA', score: m.cha, mod: formatAbilityModifier(m.cha) }
    ];
  });

  getSpellLevelRows(sc: Spellcasting): SpellLevelRow[] {
    if (!sc?.spells) {
      return [];
    }
    const defs: [string, string][] = [
      ['cantrip', 'Cantrips (at will)'],
      ['first', '1st level'],
      ['second', '2nd level'],
      ['third', '3rd level'],
      ['fourth', '4th level'],
      ['fifth', '5th level'],
      ['sixth', '6th level'],
      ['seventh', '7th level'],
      ['eighth', '8th level'],
      ['ninth', '9th level']
    ];
    const rows: SpellLevelRow[] = [];
    for (const [level, [key, title]] of defs.entries()) {
      // spell lists are keyed by name ("first") in most entries and by number ("1") in some
      const group = sc.spells[key] ?? sc.spells[String(level)];
      if (group?.spells?.length) {
        const slotSuffix = key !== 'cantrip' && group.slots ? ` (${group.slots} slots)` : '';
        rows.push({
          label: `${title}${slotSuffix}`,
          spells: group.spells.join(', ')
        });
      }
    }
    return rows;
  }

  onTokenError(): void {
    this.failedTokenUrl.set(this.tokenUrl());
  }
}
