import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import {
  faAngleDown,
  faAngleUp,
  faCheck,
  faCopy,
  faFloppyDisk,
  faMinus,
  faPlus,
  faRotateLeft,
  faXmark
} from '@fortawesome/free-solid-svg-icons';

import { MonsterComponent } from 'src/app/pages/compendium/bestiary/monster/monster.component';
import { createMonsterFilters } from 'src/app/shared/monster-filter-bar/monster-filters';
import { MonsterFilterBarComponent } from 'src/app/shared/monster-filter-bar/monster-filter-bar.component';
import { Monster } from 'src/app/models/monster';
import { createCopyFeedback } from 'src/app/shared/helpers/clipboard';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { levelXp, levelXp2024 } from 'src/app/shared/helpers/monster/experienceMaps';
import { getMonsterType, getSortCr, getXpByCr, translateAlignment, translateSize } from 'src/app/shared/helpers/monster/monster.utils';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { ENCOUNTERS_STORAGE_KEY, readJson, writeJson } from 'src/app/shared/helpers/storage';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const PARTY_STORAGE_KEY = 'eotcc_encounter_party_v1';
const CURRENT_STORAGE_KEY = 'eotcc_encounter_current_v1';

type Ruleset = '2024' | '2014';

interface EncounterMonster {
  monster: Monster;
  number: number;
}

interface StoredMonster {
  monsterId: string;
  monsterName: string;
  number: number;
}

interface SavedEncounter {
  id: string;
  name: string;
  ruleset: Ruleset;
  partySize: number;
  partyLevel: number;
  entries: StoredMonster[];
}

// the encounter being built, kept so leaving the page doesn't lose it
interface StoredCurrentEncounter {
  name: string;
  entries: StoredMonster[];
}

interface StoredPartySettings {
  partySize?: number;
  partyLevel?: number;
  ruleset?: Ruleset;
}

// CR pill colour for a single monster: the first tier whose XP threshold it exceeds, else 'trivial'
type MonsterTier = 'deadly' | 'hard' | 'medium' | 'easy' | 'pair' | 'group' | 'trivial';
type TierThresholds = [MonsterTier, number][];

@Component({
  imports: [
    DecimalPipe,
    TitleCasePipe,
    FormsModule,
    IconComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    MonsterFilterBarComponent,
    SearchBarComponent,
    MonsterComponent
  ],
  selector: 'app-encounter-builder',
  templateUrl: './encounter-builder.component.html',
  styleUrls: ['./encounter-builder.component.scss']
})
export class EncounterBuilderComponent implements OnInit {
  readonly faFloppyDisk = faFloppyDisk;
  readonly faPlus = faPlus;
  readonly faMinus = faMinus;
  readonly faAngleUp = faAngleUp;
  readonly faAngleDown = faAngleDown;
  readonly faCopy = faCopy;
  readonly faCheck = faCheck;
  readonly faRotateLeft = faRotateLeft;
  readonly faXmark = faXmark;

  readonly levelXp = levelXp;
  readonly levelXp2024 = levelXp2024;

  readonly ruleset = signal<Ruleset>('2024');
  readonly partySize = signal(5);
  readonly partyLevel = signal(9);

  readonly showMonsterTable = signal(true);
  readonly showLegend = signal(true);

  readonly currMonster = signal<Monster | undefined>(undefined);
  readonly monsters = signal<Monster[]>([]); // everything with a CR
  readonly currEncounter = signal<EncounterMonster[]>([]);

  readonly encounterName = signal('');
  readonly savedEncounters = signal<SavedEncounter[]>([]);

  private readonly clipboard = createCopyFeedback();
  readonly copied = this.clipboard.copied;

  readonly getXpByCr = getXpByCr;

  private dataService = inject(DndDataService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);

  private readonly monsterFilters = createMonsterFilters();
  readonly filters = this.monsterFilters.filters;
  readonly filteredMonsters = computed(() => this.monsterFilters.apply(this.monsters()));

  readonly columns: ReferenceTableColumn<Monster>[] = [
    {
      key: 'add',
      label: '',
      width: '5%',
      sortable: false,
      action: {
        icon: faPlus,
        btnClass: 'btn btn-sm btn-success',
        ariaLabel: 'Add monster to encounter',
        onClick: monster => this.addMonster(monster)
      }
    },
    {
      key: 'name',
      label: 'Name',
      width: '28%',
      value: m => m.name
    },
    {
      key: 'cr',
      label: 'CR',
      width: '17%',
      align: 'center',
      value: m => m.crLabel,
      sortValue: m => getSortCr(m.cr)
    },
    {
      key: 'size',
      label: 'Size',
      width: '12%',
      value: m => translateSize(m.size)
    },
    {
      key: 'type',
      label: 'Type',
      width: '18%',
      value: m => getMonsterType(m.type)
    },
    {
      key: 'alignment',
      label: 'Alignment',
      width: '14%',
      value: m => translateAlignment(m.alignment)
    },
    {
      key: 'source',
      label: 'Src',
      width: '6%',
      align: 'right',
      value: m => m.source,
      cellClass: m => sourceColorClass(m.source)
    }
  ];

  readonly rowKey = (monster: Monster) => monster.id;

  readonly totalMonsterCount = computed(() =>
    this.currEncounter().reduce((sum, entry) => sum + entry.number, 0)
  );

  // XP a single monster must exceed to earn each colour, highest first
  private readonly tierThresholds = computed<TierThresholds>(() => {
    const size = this.partySize();
    const level = this.partyLevel();

    if (this.ruleset() === '2024') {
      // 2024 has no Hard band: High / Moderate / Low
      const budget = levelXp2024[level];
      const moderate = budget.moderate * size;
      return [
        ['deadly', budget.high * size],
        ['medium', moderate],
        ['easy', budget.low * size],
        ['pair', moderate / 2],
        ['group', moderate / 4]
      ];
    }

    // 2014 divides by the encounter multiplier a lone monster / pair / group / horde would get
    const budget = levelXp[level];
    const mediumXp = budget.medium * size;
    let single = 1;
    let pair = 1.5;
    let group = 2;
    if (size < 3) {
      single = 1.5;
      pair = 2;
      group = 2.5;
    } else if (size > 5) {
      single = 0.5;
      pair = 1;
      group = 1.5;
    }
    return [
      ['deadly', (budget.deadly * size) / single],
      ['hard', (budget.hard * size) / single],
      ['medium', mediumXp / single],
      ['easy', (budget.easy * size) / single],
      ['pair', mediumXp / (2 * pair)],
      ['group', mediumXp / (4 * group)]
    ];
  });

  readonly encounterXp = computed(() =>
    this.currEncounter().reduce((total, m) => total + getXpByCr(m.monster.cr) * m.number, 0)
  );

  readonly adjustedXp = computed(() => {
    const totalXp = this.encounterXp();
    return this.ruleset() === '2024' ? totalXp : totalXp * this.getMultiplier(this.totalMonsterCount());
  });

  readonly currEncounterDifficulty = computed(() => {
    const xpValue = this.adjustedXp();
    const size = this.partySize();
    const level = this.partyLevel();

    if (this.ruleset() === '2024') {
      const budget = levelXp2024[level];
      if (xpValue === 0 || xpValue < budget.low * size) {
        return 'trivial';
      } else if (xpValue < budget.moderate * size) {
        return 'low';
      } else if (xpValue < budget.high * size) {
        return 'moderate';
      }
      return 'high';
    }

    const partyBudget = levelXp[level];
    if (xpValue < partyBudget.easy * size) {
      return 'trivial';
    } else if (xpValue < partyBudget.medium * size) {
      return 'easy';
    } else if (xpValue < partyBudget.hard * size) {
      return 'medium';
    } else if (xpValue < partyBudget.deadly * size) {
      return 'hard';
    }
    return 'deadly';
  });

  readonly maxBudgetXp = computed(() => {
    const size = this.partySize();
    const level = this.partyLevel();
    return this.ruleset() === '2024' ? levelXp2024[level].high * size : levelXp[level].deadly * size;
  });

  readonly budgetFillPercent = computed(() => {
    const max = this.maxBudgetXp();
    if (max <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((this.adjustedXp() / max) * 100));
  });

  readonly difficultyBadgeClass = computed(() => {
    switch (this.currEncounterDifficulty()) {
      case 'high':
      case 'deadly':
        return 'monster-cr-deadly';
      case 'hard':
        return 'monster-cr-hard';
      case 'moderate':
      case 'medium':
        return 'monster-cr-medium';
      case 'low':
      case 'easy':
        return 'monster-cr-easy';
      default:
        return 'monster-cr-trivial';
    }
  });

  constructor() {
    // holds off until the monsters load, since the stored encounter can't be restored before then
    effect(() => {
      if (this.monsters().length) {
        const current: StoredCurrentEncounter = { name: this.encounterName(), entries: this.toStored(this.currEncounter()) };
        writeJson(CURRENT_STORAGE_KEY, current);
      }
    });
  }

  ngOnInit(): void {
    this.restorePartySettings();
    this.savedEncounters.set(this.loadSavedEncounters());
    this.dataService
      .getMonsters()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: monsters => {
          this.monsters.set(monsters.filter(monster => monster.cr !== 'N/A'));
          this.restoreCurrentEncounter();
        },
        error: () => showServerError(this.router)
      });
  }

  removeMonster(index: number): void {
    this.currEncounter.update(list => list.filter((_, i) => i !== index));
  }

  buildEncounterSummary(): string {
    const mode = this.ruleset();
    const size = this.partySize();
    const level = this.partyLevel();
    const title = this.encounterName().trim() || 'Untitled Encounter';
    const header = `${title} (${mode} DMG) — ${size}× Level ${level}`;
    const lines = this.currEncounter().map(
      e =>
        `- ${e.number}× ${e.monster.name} (CR ${e.monster.crLabel}, ${getXpByCr(e.monster.cr).toLocaleString('en-US')} XP)`
    );
    const totalXp = this.encounterXp();
    const adjXp = this.adjustedXp();
    const diff = this.currEncounterDifficulty();
    const perPlayer = Math.round(totalXp / size).toLocaleString('en-US');
    const xpLine =
      mode === '2014'
        ? `Total XP: ${totalXp.toLocaleString('en-US')} (${perPlayer}/player) | Adjusted XP: ${adjXp.toLocaleString('en-US')} | Difficulty: ${diff}`
        : `Total XP: ${totalXp.toLocaleString('en-US')} (${perPlayer}/player) | Difficulty: ${diff}`;
    return [header, ...lines, xpLine].join('\n');
  }

  copyEncounterSummary(): void {
    if (this.currEncounter().length > 0) {
      this.clipboard.copy(this.buildEncounterSummary());
    }
  }

  setRuleset(mode: Ruleset): void {
    this.ruleset.set(mode);
    this.persistPartySettings();
  }

  stepPartySize(delta: number): void {
    this.partySize.update(s => Math.max(1, Math.min(10, s + delta)));
    this.persistPartySettings();
  }

  stepPartyLevel(delta: number): void {
    this.partyLevel.update(l => Math.max(1, Math.min(20, l + delta)));
    this.persistPartySettings();
  }

  setPartySize(rawValue: number | string): void {
    const size = Number(rawValue);
    this.partySize.set(Number.isFinite(size) ? Math.max(1, Math.min(10, Math.round(size))) : 4);
    this.persistPartySettings();
  }

  setPartyLevel(rawValue: number | string): void {
    const level = Number(rawValue);
    this.partyLevel.set(Number.isFinite(level) ? Math.max(1, Math.min(20, Math.round(level))) : 1);
    this.persistPartySettings();
  }

  setCurrMonster(clickedMonster: Monster): void {
    this.currMonster.set(clickedMonster);
  }

  addMonster(clickedMonster: Monster): void {
    this.currEncounter.update(list => {
      const idx = list.findIndex(encEntry => encEntry.monster === clickedMonster);
      if (idx >= 0) {
        return list.map((entry, i) => (i === idx ? { ...entry, number: entry.number + 1 } : entry));
      }
      return [...list, { monster: clickedMonster, number: 1 }];
    });
  }

  encounterChange(index: number, change: number): void {
    this.currEncounter.update(list => {
      const target = list[index];
      if (!target) {
        return list;
      }
      const nextCount = target.number + change;
      if (nextCount < 1) {
        return list.filter((_, i) => i !== index);
      }
      return list.map((entry, i) => (i === index ? { ...entry, number: nextCount } : entry));
    });
  }

  setMonsterCount(index: number, rawValue: number | string): void {
    const parsed = Math.round(Number(rawValue));
    this.currEncounter.update(list => {
      if (!Number.isFinite(parsed) || parsed < 1) {
        return list.filter((_, i) => i !== index);
      }
      return list.map((entry, i) => (i === index ? { ...entry, number: parsed } : entry));
    });
  }

  clearEncounter(): void {
    this.currEncounter.set([]);
    this.encounterName.set('');
  }

  saveEncounter(): void {
    const current = this.currEncounter();
    if (current.length === 0) {
      return;
    }
    const name = this.encounterName().trim() || `Encounter (${current[0].monster.name})`;
    const saved: SavedEncounter = {
      id: `${Date.now()}`,
      name,
      ruleset: this.ruleset(),
      partySize: this.partySize(),
      partyLevel: this.partyLevel(),
      entries: this.toStored(current)
    };
    this.savedEncounters.update(list => {
      const existingIdx = list.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
      if (existingIdx >= 0) {
        return list.map((item, i) => (i === existingIdx ? saved : item));
      }
      return [saved, ...list];
    });
    this.encounterName.set(name);
    this.persistSavedEncounters();
  }

  loadEncounter(saved: SavedEncounter): void {
    this.applyPartySettings({
      ruleset: saved.ruleset || '2024',
      partySize: saved.partySize,
      partyLevel: saved.partyLevel
    });
    this.encounterName.set(saved.name);
    this.currEncounter.set(this.fromStored(saved.entries));
    this.persistPartySettings();
  }

  deleteSavedEncounter(id: string): void {
    this.savedEncounters.update(list => list.filter(e => e.id !== id));
    this.persistSavedEncounters();
  }

  // 2014 DMG encounter multiplier, shifted one step for small (<3) or large (6+) parties
  getMultiplier(monsterCount: number): number {
    const partySize = this.partySize();
    const multipliers = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
    let multiplierCategory: number;

    if (monsterCount === 0) {
      return 0;
    } else if (monsterCount === 1) {
      multiplierCategory = 1;
    } else if (monsterCount === 2) {
      multiplierCategory = 2;
    } else if (monsterCount < 7) {
      multiplierCategory = 3;
    } else if (monsterCount < 11) {
      multiplierCategory = 4;
    } else if (monsterCount < 15) {
      multiplierCategory = 5;
    } else {
      multiplierCategory = 6;
    }

    if (partySize < 3) {
      multiplierCategory++;
    } else if (partySize > 5) {
      multiplierCategory--;
    }

    return multipliers[multiplierCategory];
  }

  getMonsterDifficulty(cr: string): MonsterTier {
    const monsterXp = getXpByCr(cr);
    if (!monsterXp) {
      return 'trivial';
    }
    return this.tierThresholds().find(([, threshold]) => monsterXp > threshold)?.[0] ?? 'trivial';
  }

  private toStored(encounter: EncounterMonster[]): StoredMonster[] {
    return encounter.map(({ monster, number }) => ({ monsterId: monster.id, monsterName: monster.name, number }));
  }

  // skips monsters that are no longer in the bestiary
  private fromStored(entries: StoredMonster[]): EncounterMonster[] {
    const allMonsters = this.monsters();
    const loaded: EncounterMonster[] = [];
    for (const entry of entries) {
      const found = allMonsters.find(m => m.id === entry.monsterId || m.name === entry.monsterName);
      const count = typeof entry.number === 'number' && Number.isFinite(entry.number) ? Math.max(1, Math.round(entry.number)) : 1;
      if (found) {
        loaded.push({ monster: found, number: count });
      }
    }
    return loaded;
  }

  private restoreCurrentEncounter(): void {
    const stored = readJson(CURRENT_STORAGE_KEY) as Partial<StoredCurrentEncounter> | undefined;
    if (!Array.isArray(stored?.entries)) {
      return;
    }
    this.currEncounter.set(this.fromStored(stored.entries));
    this.encounterName.set(typeof stored.name === 'string' ? stored.name : '');
  }

  private loadSavedEncounters(): SavedEncounter[] {
    const parsed = readJson(ENCOUNTERS_STORAGE_KEY);
    return Array.isArray(parsed) ? (parsed as SavedEncounter[]) : [];
  }

  private persistSavedEncounters(): void {
    writeJson(ENCOUNTERS_STORAGE_KEY, this.savedEncounters());
  }

  private restorePartySettings(): void {
    const parsed = readJson(PARTY_STORAGE_KEY) as Partial<StoredPartySettings> | undefined;
    if (!parsed || typeof parsed !== 'object') {
      return;
    }
    this.applyPartySettings(parsed);
  }

  private applyPartySettings(settings: Partial<StoredPartySettings>): void {
    if (typeof settings.partySize === 'number' && Number.isFinite(settings.partySize)) {
      this.partySize.set(Math.min(10, Math.max(1, Math.round(settings.partySize))));
    }
    if (typeof settings.partyLevel === 'number' && Number.isFinite(settings.partyLevel)) {
      this.partyLevel.set(Math.min(20, Math.max(1, Math.round(settings.partyLevel))));
    }
    if (settings.ruleset === '2024' || settings.ruleset === '2014') {
      this.ruleset.set(settings.ruleset);
    }
  }

  private persistPartySettings(): void {
    const settings: StoredPartySettings = {
      partySize: this.partySize(),
      partyLevel: this.partyLevel(),
      ruleset: this.ruleset()
    };
    writeJson(PARTY_STORAGE_KEY, settings);
  }
}
