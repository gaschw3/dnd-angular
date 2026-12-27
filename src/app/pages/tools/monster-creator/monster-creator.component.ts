import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  faCheck,
  faCopy,
  faFloppyDisk,
  faMinus,
  faPlus,
  faRotateLeft,
  faRotateRight,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import { EMPTY, catchError, filter, map, switchMap } from 'rxjs';

import {
  ABILITIES,
  ALIGNMENTS,
  CREATURE_TYPES,
  HIT_DICE,
  KINDS,
  RANKS,
  ROLES,
  SHAPES,
  SPELL_THEMES,
  SpellListId,
  createMonster,
  monsterToJson,
  monsterToText,
  styleName
} from 'src/app/models/monster-creator';
import { MonsterComponent } from 'src/app/pages/compendium/bestiary/monster/monster.component';
import { createKeyedCopyFeedback } from 'src/app/shared/helpers/clipboard';
import { capitalize } from 'src/app/shared/helpers/format.utils';
import { sizeMap } from 'src/app/shared/helpers/monster/sizeMap';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MonsterAbilitiesComponent } from './monster-abilities/monster-abilities.component';
import { MonsterCreatorStore } from './monster-creator.store';
import { MonsterNumbersComponent } from './monster-numbers/monster-numbers.component';
import { MonsterSpellsComponent } from './monster-spells/monster-spells.component';

// inputs that hold text have an undo of their own
const TEXT_FIELD = 'textarea, input:not([type="range"], [type="checkbox"]), [contenteditable]';

const SPELL_LIST_OPTIONS: readonly { id: SpellListId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'arcane', label: 'Arcane' },
  { id: 'divine', label: 'Divine' },
  { id: 'primal', label: 'Primal' }
];

@Component({
  imports: [IconComponent, MonsterAbilitiesComponent, MonsterComponent, MonsterNumbersComponent, MonsterSpellsComponent],
  providers: [MonsterCreatorStore],
  selector: 'app-monster-creator',
  templateUrl: './monster-creator.component.html',
  styleUrls: ['./monster-creator.component.scss'],
  host: { '(window:keydown)': 'onKeydown($event)' }
})
export class MonsterCreatorComponent {
  readonly faCheck = faCheck;
  readonly faCopy = faCopy;
  readonly faFloppyDisk = faFloppyDisk;
  readonly faMinus = faMinus;
  readonly faPlus = faPlus;
  readonly faRotateLeft = faRotateLeft;
  readonly faRotateRight = faRotateRight;
  readonly faXmark = faXmark;

  readonly roles = ROLES;
  readonly ranks = RANKS;
  readonly crSteps = CR_STEPS;
  readonly sizes = Object.keys(HIT_DICE).map(code => ({ code, label: capitalize(sizeMap[code]) }));
  readonly types = CREATURE_TYPES.map(type => ({ type, label: capitalize(type) }));
  readonly creatureKinds = KINDS;
  readonly shapes = SHAPES;
  readonly alignments = ALIGNMENTS;
  readonly abilityKeys = ABILITIES;
  readonly spellListOptions = SPELL_LIST_OPTIONS;
  readonly spellThemes = SPELL_THEMES;
  readonly styleName = styleName;

  private readonly data = inject(DndDataService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly store = inject(MonsterCreatorStore);

  readonly copyFailed = signal(false); // the monster to tweak couldn't be loaded

  private readonly clipboard = createKeyedCopyFeedback<'text' | 'json'>();
  readonly copiedKey = this.clipboard.copiedKey;

  constructor() {
    this.route.queryParamMap
      .pipe(
        map(params => params.get('from')),
        filter((id): id is string => !!id),
        switchMap(id =>
          this.data.getMonsters().pipe(
            map(monsters => monsters.find(monster => monster.id === id)),
            catchError(() => {
              this.copyFailed.set(true);
              return EMPTY;
            })
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(monster => {
        if (monster) {
          this.store.loadFromMonster(monster);
        }
        this.router.navigate([], { replaceUrl: true, queryParams: {} });
      });
  }

  onKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) {
      return;
    }
    if (event.target instanceof Element && event.target.closest(TEXT_FIELD)) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      if (event.shiftKey) {
        this.store.redo();
      } else {
        this.store.undo();
      }
    } else if (key === 'y') {
      event.preventDefault();
      this.store.redo();
    }
  }

  copyText(): void {
    this.clipboard.copy(monsterToText(createMonster(this.store.draft(), { keepDice: true }), this.store.choices().named), 'text');
  }

  copyJson(): void {
    this.clipboard.copy(monsterToJson(this.store.raw()), 'json');
  }
}
