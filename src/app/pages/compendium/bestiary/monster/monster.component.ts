import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { Entry } from 'src/app/models/entry';
import { Action, Monster } from 'src/app/models/monster';
import { getMonsterType, getProficiencyBonus, getXpByCr, translateAlignment, translateSize } from 'src/app/shared/helpers/monster/monster.utils';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { abilityModifier, capitalize, formatBonus, formatEntryName, titlecaseExcept } from 'src/app/shared/helpers/format.utils';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { TabListDirective, uniqueTabsId } from 'src/app/shared/tab-list/tab-list.directive';

export interface StatBlockAbility {
  label: string;
  score: number;
  mod: string;
  save: string;
  proficient: boolean;
}

export interface ActionSection {
  title: string;
  intro?: string[];
  actions: Action[];
}

type LoreState = { status: 'loading' | 'failed' } | { status: 'ready'; entries: Entry[] };

// where the token art is filed, when it isn't under the source the app shows
const TOKEN_SOURCES: Readonly<Record<string, string>> = { "PHB'24": 'XPHB', "DMG'24": 'XDMG', "MM'24": 'XMM' };

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent, RichTextPipe, TabListDirective],
  selector: 'app-monster',
  templateUrl: './monster.component.html',
  styleUrls: ['./monster.component.scss']
})
export class MonsterComponent {
  private readonly data = inject(DndDataService);

  readonly monster = input.required<Monster>();
  readonly formatEntryName = formatEntryName;
  readonly tabsId = uniqueTabsId();

  // every monster opens on its stat block
  readonly tab = linkedSignal<Monster, 'stats' | 'lore'>({ source: this.monster, computation: () => 'stats' });

  readonly lore = toSignal(
    toObservable(computed(() => (this.tab() === 'lore' ? this.monster() : undefined))).pipe(
      switchMap(monster =>
        monster
          ? this.data.getMonsterLore(monster).pipe(
              map((entries): LoreState => ({ status: 'ready', entries })),
              catchError(() => of<LoreState>({ status: 'failed' })),
              startWith<LoreState>({ status: 'loading' })
            )
          : of<LoreState>({ status: 'loading' })
      )
    ),
    { initialValue: { status: 'loading' } as LoreState }
  );

  private failedTokenUrl = signal('');

  readonly tokenUrl = computed(() => {
    const m = this.monster();
    if (!m.hasToken) {
      return '';
    }
    const name = m.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // Deep Rothé is filed as Deep Rothe
    return `https://5e.tools/img/bestiary/tokens/${TOKEN_SOURCES[m.source] ?? m.source}/${name}.webp`;
  });

  readonly showToken = computed(() => {
    const url = this.tokenUrl();
    return Boolean(url) && this.failedTokenUrl() !== url;
  });

  readonly tokenSizeClass = computed(() => `monster-token-${this.monster().size.at(-1)?.toLowerCase() ?? 'm'}`);

  // "Small or Medium Undead (Wizard), Neutral Evil"
  readonly subtitle = computed(() => {
    const { size, type, alignment } = this.monster();
    const sizeAndType = [translateSize(size), getMonsterType(type)].filter(Boolean).join(' ');
    return [sizeAndType, translateAlignment(alignment)].filter(Boolean).map(titlecaseExcept).join(', ');
  });

  // "21 (XP 33,000, or 41,000 in lair; PB +7)", or "23, or 24 in lair (XP 50,000; PB +7)"
  readonly crText = computed(() => {
    const { cr, crNote, xpLair } = this.monster();
    const xp = getXpByCr(cr);
    if (!xp) {
      return cr;
    }
    const lairText = xpLair ? `, or ${xpLair.toLocaleString('en-US')} in lair` : '';
    const rating = crNote ? `${cr}, or ${crNote}` : cr;
    return `${rating} (XP ${xp.toLocaleString('en-US')}${lairText}; PB +${getProficiencyBonus(cr)})`;
  });

  readonly immunitiesText = computed(() => {
    const { immuneText, conditionImmuneText } = this.monster();
    return [immuneText, conditionImmuneText].filter(Boolean).join('; ');
  });

  readonly languagesText = computed(() => capitalize(this.monster().languages?.join(', ')) || 'None');

  readonly abilities = computed<StatBlockAbility[]>(() => {
    const m = this.monster();
    return (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).flatMap(ability => {
      const score = m[ability];
      if (score === undefined) {
        return [];
      }
      const mod = formatBonus(abilityModifier(score));
      const save = m.save?.[ability];
      return [{ label: ability, score, mod, save: save ?? mod, proficient: save !== undefined }];
    });
  });

  // "+17 (27)"; companions and summons with no CR act on your initiative
  readonly initiativeText = computed(() => {
    const { cr, dex, initiative } = this.monster();
    const bonus = initiative ?? (dex === undefined || cr === 'N/A' ? undefined : abilityModifier(dex));
    if (bonus === undefined) {
      return '';
    }
    return `{@dice 1d20${formatBonus(bonus)}|${formatBonus(bonus)}} (${10 + bonus})`;
  });

  readonly actionSections = computed<ActionSection[]>(() => {
    const m = this.monster();
    const legendaryIntro = m.legendaryHeader ?? (m.legendaryUses ? [`{@b Uses:} ${m.legendaryUses}`] : []);
    return [
      { title: 'Actions', actions: m.action ?? [] },
      { title: 'Bonus Actions', actions: m.bonus ?? [] },
      { title: 'Reactions', actions: m.reaction ?? [] },
      { title: 'Legendary Actions', intro: legendaryIntro, actions: m.legendary ?? [] },
      { title: 'Mythic Actions', intro: m.mythicHeader, actions: m.mythic ?? [] }
    ].filter(section => section.actions.length);
  });

  onTokenError(): void {
    this.failedTokenUrl.set(this.tokenUrl());
  }
}
