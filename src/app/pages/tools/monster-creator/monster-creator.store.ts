import { Injectable, computed, effect, signal } from '@angular/core';

import { RawMonster, normalizeMonster } from 'src/app/models/monster';
import {
  ABILITIES,
  Ability,
  AbilityKind,
  BorrowableAbility,
  DraftAbility,
  MonsterChoices,
  MonsterDraft,
  MonsterEdits,
  NewAbility,
  RoleId,
  SpellBucket,
  SpellPick,
  StyleId,
  abilityEntries,
  abilityText,
  addSpell,
  borrow,
  createMonster,
  draftFromMonster,
  freshDraft,
  monsterStats,
  nextAbilityId,
  originSpells,
  rankOf,
  removeSpell,
  restoreDraft,
  roleById,
  roleOf,
  shuffleSpells,
  spellPlan,
  spellRows,
  styleOf,
  suggestedSpells,
  swapSpell,
  toggleRechargeName,
  withChoices,
  withText,
  worthText
} from 'src/app/models/monster-creator';
import { MONSTERS_STORAGE_KEY, readJson, writeJson } from 'src/app/shared/helpers/storage';
import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import { createHistory } from './history';

interface StoredMonsters {
  current?: MonsterDraft;
  saved?: MonsterDraft[];
}

const SPELLS_SUGGESTED = 8;

// whether two drafts say the same, whatever order their keys are in
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter(key => objA[key] !== undefined);
  const keysB = Object.keys(objB).filter(key => objB[key] !== undefined);
  return keysA.length === keysB.length && keysA.every(key => sameValue(objA[key], objB[key]));
}

// component-scoped state shared by MonsterCreatorComponent and its card subcomponents
@Injectable()
export class MonsterCreatorStore {
  private readonly stored = readJson(MONSTERS_STORAGE_KEY) as StoredMonsters | undefined;
  private readonly history = createHistory<MonsterDraft>(restoreDraft(this.stored?.current) ?? freshDraft());

  readonly draft = this.history.value;
  readonly canUndo = this.history.canUndo;
  readonly canRedo = this.history.canRedo;
  readonly saved = signal<MonsterDraft[]>(
    (Array.isArray(this.stored?.saved) ? this.stored.saved : []).flatMap(entry => {
      const draft = restoreDraft(entry);
      return draft ? [draft] : [];
    })
  );

  readonly editingId = signal<number | undefined>(undefined);

  readonly choices = computed(() => this.draft().choices);
  readonly role = computed(() => roleOf(this.choices()));
  readonly style = computed(() => styleOf(this.choices()));
  readonly rank = computed(() => rankOf(this.choices()));
  readonly worthText = computed(() => worthText(this.choices()));
  readonly stats = computed(() => monsterStats(this.draft()));
  readonly raw = computed(() => createMonster(this.draft()));
  readonly monster = computed(() => normalizeMonster(this.raw()));
  readonly crIndex = computed(() => (CR_STEPS as readonly string[]).indexOf(this.choices().cr));
  readonly hasEdits = computed(() => Object.keys(this.draft().edits).length > 0);

  // Multiattack only applies once the CR has more than one attack
  readonly abilities = computed(() => {
    const draft = this.draft();
    return draft.abilities.filter(ability => abilityEntries(ability, draft, this.stats()));
  });

  private readonly spellPlan = computed(() => spellPlan(this.draft()));

  // undefined when it doesn't cast spells
  readonly spellRows = computed(() => {
    const plan = this.spellPlan();
    return plan && spellRows(plan);
  });

  readonly suggestedSpells = computed(() => {
    const plan = this.spellPlan();
    return plan ? suggestedSpells(plan, SPELLS_SUGGESTED) : [];
  });

  readonly hasOriginSpells = computed(() => !!this.draft().origin?.spells?.length);
  readonly usingOriginSpells = computed(() => this.hasOriginSpells() && !!this.draft().spells?.onlyAdded);

  readonly hasSpellChanges = computed(() => {
    const draft = this.draft();
    if (draft.origin?.spells?.length) {
      return (
        !sameValue(draft.spells, originSpells(draft.origin)) ||
        draft.choices.spellTheme !== undefined ||
        (draft.origin.spellList !== undefined && draft.choices.spellList !== draft.origin.spellList)
      );
    }
    const { seed, levels, added, onlyAdded } = draft.spells ?? {};
    return seed !== undefined || Object.keys(levels ?? {}).length > 0 || !!added?.length || !!onlyAdded;
  });

  readonly isSaved = computed(() => {
    const current = this.draft();
    return this.saved().some(entry => sameValue(entry, current));
  });

  constructor() {
    effect(() => writeJson(MONSTERS_STORAGE_KEY, { current: this.draft(), saved: this.saved() } satisfies StoredMonsters));
  }

  // ---------- history ----------

  // picking what's already picked isn't a change, so it leaves undo and redo alone
  private commit(change: (draft: MonsterDraft) => MonsterDraft, { coalesceTag, closeEditor }: { coalesceTag?: string; closeEditor?: boolean } = {}): void {
    const prevStyle = this.choices().style;
    const changeIfNew = (draft: MonsterDraft): MonsterDraft => {
      const next = change(draft);
      return sameValue(next, draft) ? draft : next;
    };
    if (!this.history.commit(changeIfNew, coalesceTag)) {
      return;
    }
    this.syncEditor(closeEditor || this.choices().style !== prevStyle);
  }

  undo(): void {
    if (this.history.undo()) {
      this.syncEditor(false);
    }
  }

  redo(): void {
    if (this.history.redo()) {
      this.syncEditor(false);
    }
  }

  // a new ability can get the id of one that's gone, and shouldn't open in its place
  private syncEditor(forceClose: boolean): void {
    if (forceClose || !this.abilities().some(ability => ability.id === this.editingId())) {
      this.editingId.set(undefined);
    }
  }

  // ---------- choices ----------

  choose(change: Partial<MonsterChoices>, coalesceTag?: string): void {
    this.commit(draft => withChoices(draft, change, Math.random), { coalesceTag });
  }

  setRole(role: RoleId): void {
    this.setStyle(role === this.role().id ? this.choices().style : roleById(role).styles[0].id);
  }

  setStyle(style: StyleId): void {
    this.choose({ style }); // even the current one, since that counts as picking it
  }

  setCrIndex(index: number, coalesceTag?: string): void {
    const cr = CR_STEPS[Math.max(0, Math.min(CR_STEPS.length - 1, index))];
    this.choose({ cr }, coalesceTag);
  }

  // everything but the style and CR goes back to the usual
  startOver(): void {
    const { style, cr } = this.choices();
    this.commit(() => freshDraft({ style, cr }), { closeEditor: true });
  }

  loadFromMonster(monster: RawMonster): void {
    this.commit(() => draftFromMonster(monster), { closeEditor: true });
  }

  // ---------- numbers ----------

  isEdited(key: keyof MonsterEdits): boolean {
    return this.draft().edits[key] !== undefined;
  }

  // an undefined value goes back to the generated one
  edit(change: Partial<MonsterEdits>): void {
    this.commit(draft => {
      const merged = { ...draft.edits, ...change };
      return { ...draft, edits: Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)) };
    });
  }

  resetEdit(key: keyof MonsterEdits): void {
    this.edit({ [key]: undefined });
  }

  resetEdits(): void {
    this.commit(draft => ({ ...draft, edits: {} }));
  }

  toggleSave(ability: Ability): void {
    const saves = this.stats().saves;
    this.edit({ saves: saves.includes(ability) ? saves.filter(save => save !== ability) : ABILITIES.filter(key => key === ability || saves.includes(key)) });
  }

  // ---------- abilities ----------

  private updateAbility(id: number, change: (ability: DraftAbility, draft: MonsterDraft) => DraftAbility): void {
    this.commit(draft => ({ ...draft, abilities: draft.abilities.map(ability => (ability.id === id ? change(ability, draft) : ability)) }));
  }

  renameAbility(id: number, name: string): void {
    const trimmed = name.trim();
    if (trimmed) {
      this.updateAbility(id, ability => ({ ...ability, name: trimmed }));
    }
  }

  setAbilityKind(id: number, kind: AbilityKind): void {
    this.updateAbility(id, ability => ({ ...ability, kind }));
  }

  setAbilityText(id: number, text: string): void {
    this.updateAbility(id, (ability, draft) => (text === abilityText(ability, draft) ? ability : withText(ability, text, draft)));
  }

  // restores an edited starter ability back to its auto-scaling template text
  revertAbility(id: number): void {
    this.updateAbility(id, ability => {
      if (!ability.slot || !ability.text) {
        return ability;
      }
      const reverted = { ...ability };
      delete reverted.text;
      return reverted;
    });
  }

  toggleRecharge(id: number): void {
    this.updateAbility(id, ability => ({ ...ability, name: toggleRechargeName(ability.name) }));
  }

  swapAbility(id: number, option: NewAbility): void {
    this.updateAbility(id, () => ({ ...option, id }));
  }

  addAbility(option: NewAbility): void {
    this.commit(draft => ({ ...draft, abilities: [...draft.abilities, { ...option, id: nextAbilityId(draft.abilities) }] }));
  }

  addBlankAbility(): void {
    const id = nextAbilityId(this.draft().abilities);
    this.commit(draft => ({
      ...draft,
      abilities: [...draft.abilities, withText({ id, kind: 'action', name: 'New Ability' }, '', draft)]
    }));
    this.editingId.set(id);
  }

  addBorrowedAbility(ability: BorrowableAbility): void {
    this.commit(draft => ({ ...draft, abilities: [...draft.abilities, borrow(ability, nextAbilityId(draft.abilities))] }));
  }

  removeAbility(id: number): void {
    this.commit(draft => ({ ...draft, abilities: draft.abilities.filter(ability => ability.id !== id) }));
  }

  // swaps with the nearest visible neighbor of the same kind, since each kind has its own section
  moveAbility(id: number, step: 1 | -1): void {
    const kind = this.abilities().find(ability => ability.id === id)?.kind;
    const siblings = this.abilities().filter(ability => ability.kind === kind);
    const neighbor = siblings[siblings.findIndex(ability => ability.id === id) + step];
    if (!neighbor) {
      return;
    }
    this.commit(draft => {
      const abilities = [...draft.abilities];
      const from = abilities.findIndex(ability => ability.id === id);
      const to = abilities.findIndex(ability => ability.id === neighbor.id);
      [abilities[from], abilities[to]] = [abilities[to], abilities[from]];
      return { ...draft, abilities };
    });
  }

  // ---------- spells ----------

  addCustomSpell(name: string, bucket: SpellBucket): void {
    const typed = name.trim();
    if (!typed) {
      return;
    }
    this.commit(draft => ({ ...draft, spells: addSpell(draft.spells, typed, bucket) }));
  }

  shuffleSpells(): void {
    this.commit(draft => ({ ...draft, spells: shuffleSpells(draft.spells) }));
  }

  resetSpells(): void {
    this.commit(draft => {
      if (!draft.origin?.spells?.length) {
        return { ...draft, spells: undefined };
      }
      const { spellList } = draft.origin;
      return {
        ...draft,
        choices: { ...draft.choices, spellTheme: undefined, ...(spellList ? { spellList } : {}) },
        spells: originSpells(draft.origin)
      };
    });
  }

  useOriginSpells(): void {
    if (!this.usingOriginSpells()) {
      this.resetSpells();
    }
  }

  useGeneratedSpells(): void {
    if (this.usingOriginSpells()) {
      this.commit(draft => ({ ...draft, spells: undefined }));
    }
  }

  swapSpell(pick: SpellPick): void {
    const plan = this.spellPlan();
    if (plan) {
      this.commit(draft => ({ ...draft, spells: swapSpell(plan, pick) }));
    }
  }

  removeSpell(pick: SpellPick): void {
    const plan = this.spellPlan();
    if (plan) {
      this.commit(draft => ({ ...draft, spells: removeSpell(plan, pick) }));
    }
  }

  // ---------- saved ----------

  save(): void {
    const draft = this.draft();
    const name = draft.choices.name.trim();
    if (!name) {
      return;
    }
    this.saved.update(list => {
      const sameName = list.findIndex(other => other.choices.name.trim().toLowerCase() === name.toLowerCase());
      return sameName < 0 ? [draft, ...list] : list.map((other, i) => (i === sameName ? draft : other));
    });
  }

  openSaved(draft: MonsterDraft): void {
    this.commit(() => draft, { closeEditor: true });
  }

  removeSaved(name: string): void {
    const key = name.trim().toLowerCase();
    this.saved.update(list => list.filter(entry => entry.choices.name.trim().toLowerCase() !== key));
  }
}
