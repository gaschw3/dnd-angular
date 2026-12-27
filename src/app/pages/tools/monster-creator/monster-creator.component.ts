import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, computed, effect, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  faAngleDown,
  faAngleUp,
  faCheck,
  faChevronDown,
  faCopy,
  faFloppyDisk,
  faMinus,
  faPen,
  faPlus,
  faRotateLeft,
  faRotateRight,
  faShuffle,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import { EMPTY, catchError, filter, map, switchMap } from 'rxjs';

import { normalizeMonster } from 'src/app/models/monster';
import { Spell } from 'src/app/models/spell';
import {
  ABILITIES,
  ABILITY_KINDS,
  ABILITY_KIND_LABELS,
  Ability,
  AbilityKind,
  BorrowableAbility,
  CREATURE_TYPES,
  DraftAbility,
  HIT_DICE,
  KINDS,
  MonsterChoices,
  MonsterDraft,
  MonsterEdits,
  NewAbility,
  RANKS,
  ROLES,
  RoleId,
  SHAPES,
  SKILL_ABILITIES,
  SPELL_BUCKETS,
  SPELL_THEMES,
  SpellBucket,
  SpellListId,
  SpellPick,
  abilityEntries,
  abilityText,
  addSpell,
  attackBonus,
  baselineFor,
  borrow,
  createMonster,
  damageText,
  draftBasis,
  draftFromMonster,
  monsterStats,
  monsterToJson,
  monsterToText,
  newDraft,
  newOddFeatures,
  newTraits,
  nextAbilityId,
  plainText,
  rankOf,
  removeSpell,
  restoreDraft,
  roleById,
  saveDc,
  shuffleSpells,
  spellPlan,
  spellRows,
  splitList,
  styleOf,
  suggestedSpells,
  swapOptions,
  swapSpell,
  templateOf,
  withChoices,
  withText
} from 'src/app/models/monster-creator';
import { MonsterComponent } from 'src/app/pages/compendium/bestiary/monster/monster.component';
import { createKeyedCopyFeedback } from 'src/app/shared/helpers/clipboard';
import { capitalize, titleCase } from 'src/app/shared/helpers/format.utils';
import { getXpByCr } from 'src/app/shared/helpers/monster/monster.utils';
import { sizeMap } from 'src/app/shared/helpers/monster/sizeMap';
import { MONSTERS_STORAGE_KEY, readJson, writeJson } from 'src/app/shared/helpers/storage';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { AbilityPickerComponent } from './ability-picker/ability-picker.component';
import { SpellSearchComponent } from './spell-search/spell-search.component';

interface SavedMonster {
  id: string;
  draft: MonsterDraft;
}

interface StoredMonsters {
  current?: MonsterDraft;
  saved?: SavedMonster[];
}

// inputs that hold text have an undo of their own
const TEXT_FIELD = 'textarea, input:not([type="range"], [type="checkbox"]), [contenteditable]';

// the edits typed as a comma-separated list
type ListField = 'skills' | 'senses' | 'languages' | 'resist' | 'immune' | 'vulnerable' | 'conditionImmune';
type InsertTag = 'hit' | 'dc' | 'damage' | 'save';

const MAX_UNDO_STEPS = 30;
const COALESCE_MS = 1000;
const SPELLS_SUGGESTED = 8;

const ALIGNMENTS = [
  ['A', 'Any'], ['U', 'Unaligned'], ['LG', 'Lawful good'], ['NG', 'Neutral good'], ['CG', 'Chaotic good'], ['LN', 'Lawful neutral'],
  ['N', 'Neutral'], ['CN', 'Chaotic neutral'], ['LE', 'Lawful evil'], ['NE', 'Neutral evil'], ['CE', 'Chaotic evil']
] as const;

const LIST_FIELDS: readonly { key: ListField; label: string; placeholder: string }[] = [
  { key: 'skills', label: 'Skills', placeholder: 'e.g. Perception, Stealth' },
  { key: 'resist', label: 'Resistances', placeholder: 'e.g. Cold, Fire' },
  { key: 'immune', label: 'Damage immunities', placeholder: 'e.g. Poison' },
  { key: 'vulnerable', label: 'Vulnerabilities', placeholder: 'e.g. Fire' },
  { key: 'conditionImmune', label: 'Condition immunities', placeholder: 'e.g. Charmed, Frightened' },
  { key: 'senses', label: 'Senses', placeholder: 'e.g. Darkvision 60 ft.' },
  { key: 'languages', label: 'Languages', placeholder: 'e.g. Common, Goblin' }
];

const SPELL_LIST_OPTIONS: readonly { id: SpellListId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'arcane', label: 'Arcane' },
  { id: 'divine', label: 'Divine' },
  { id: 'primal', label: 'Primal' }
];

@Component({
  imports: [AbilityPickerComponent, IconComponent, MonsterComponent, NgTemplateOutlet, SpellSearchComponent],
  selector: 'app-monster-creator',
  templateUrl: './monster-creator.component.html',
  styleUrls: ['./monster-creator.component.scss'],
  host: { '(window:keydown)': 'onKeydown($event)' }
})
export class MonsterCreatorComponent {
  readonly faAngleDown = faAngleDown;
  readonly faAngleUp = faAngleUp;
  readonly faCheck = faCheck;
  readonly faChevronDown = faChevronDown;
  readonly faCopy = faCopy;
  readonly faFloppyDisk = faFloppyDisk;
  readonly faMinus = faMinus;
  readonly faPen = faPen;
  readonly faPlus = faPlus;
  readonly faRotateLeft = faRotateLeft;
  readonly faRotateRight = faRotateRight;
  readonly faShuffle = faShuffle;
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
  readonly spellBuckets = SPELL_BUCKETS;
  readonly listFields = LIST_FIELDS;
  readonly kinds = ABILITY_KINDS;
  readonly kindLabels = ABILITY_KIND_LABELS;
  readonly plainText = plainText;

  private readonly data = inject(DndDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly stored = readJson(MONSTERS_STORAGE_KEY) as StoredMonsters | undefined;
  readonly draft = signal<MonsterDraft>(restoreDraft(this.stored?.current) ?? { ...newDraft(), spells: shuffleSpells(undefined) });
  readonly saved = signal<SavedMonster[]>(
    (Array.isArray(this.stored?.saved) ? this.stored.saved : []).flatMap(entry => {
      const draft = restoreDraft(entry?.draft);
      return draft ? [{ ...entry, draft }] : [];
    })
  );

  private readonly undoStack = signal<MonsterDraft[]>([]);
  private readonly redoStack = signal<MonsterDraft[]>([]);
  private lastEditTag = '';
  private lastEditAt = 0;

  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  readonly allSpells = signal<Spell[]>([]);
  private spellsLoaded = false;

  readonly choices = computed(() => this.draft().choices);
  readonly role = computed(() => roleById(this.choices().role));
  readonly style = computed(() => styleOf(this.choices()));
  readonly rank = computed(() => rankOf(this.choices()));
  readonly worthText = computed(() => {
    const { cr } = this.choices();
    const { worth } = this.rank();
    const amount = worth < 1 ? `Worth about 1/${Math.round(1 / worth)} of a CR ${cr} monster` : worth > 1 ? `Worth about ${worth} CR ${cr} monsters` : `Worth one CR ${cr} monster`;
    return `${amount} (${Math.round(getXpByCr(cr) * worth).toLocaleString('en-US')} XP)`;
  });
  readonly stats = computed(() => monsterStats(this.draft()));
  readonly raw = computed(() => createMonster(this.draft()));
  readonly monster = computed(() => normalizeMonster(this.raw()));
  readonly crIndex = computed(() => (CR_STEPS as readonly string[]).indexOf(this.choices().cr));
  readonly hasEdits = computed(() => Object.keys(this.draft().edits).length > 0);

  // Multiattack only applies once the CR has more than one attack
  readonly abilities = computed(() => {
    const draft = this.draft();
    return draft.abilities.filter(ability => abilityEntries(ability, draft));
  });

  readonly copyFailed = signal(false); // the monster to tweak couldn't be loaded
  readonly editingId = signal<number | undefined>(undefined);
  readonly showPicker = signal(false);
  // mount once opened and keep alive when hidden so picker filters stay put
  readonly pickerOpened = linkedSignal<boolean, boolean>({ source: this.showPicker, computation: (open, previous) => open || !!previous?.value });

  private readonly pickerButton = viewChild<ElementRef<HTMLElement>>('pickerButton');

  private readonly clipboard = createKeyedCopyFeedback<'text' | 'json'>();
  readonly copiedKey = this.clipboard.copiedKey;

  constructor() {
    effect(() => writeJson(MONSTERS_STORAGE_KEY, { current: this.draft(), saved: this.saved() } satisfies StoredMonsters));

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
          this.editingId.set(undefined);
          this.commit(() => draftFromMonster(monster));
        }
        this.router.navigate([], { replaceUrl: true, queryParams: {} });
      });
  }

  // ---------- history ----------

  private commit(change: (draft: MonsterDraft) => MonsterDraft, coalesceTag?: string): void {
    const current = this.draft();
    const next = change(current);
    if (next === current) {
      return;
    }
    const now = Date.now();
    const coalesce = !!coalesceTag && coalesceTag === this.lastEditTag && now - this.lastEditAt < COALESCE_MS;
    if (!coalesce) {
      this.undoStack.update(stack => [...stack.slice(-(MAX_UNDO_STEPS - 1)), current]);
    }
    this.redoStack.set([]);
    this.lastEditTag = coalesceTag ?? '';
    this.lastEditAt = now;
    this.draft.set(next);
  }

  undo(): void {
    const stack = this.undoStack();
    if (!stack.length) {
      return;
    }
    const previous = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.redoStack.update(redo => [...redo.slice(-(MAX_UNDO_STEPS - 1)), this.draft()]);
    this.lastEditTag = '';
    this.draft.set(previous);
    this.closeLostEditor();
  }

  redo(): void {
    const stack = this.redoStack();
    if (!stack.length) {
      return;
    }
    const next = stack[stack.length - 1];
    this.redoStack.set(stack.slice(0, -1));
    this.undoStack.update(undo => [...undo.slice(-(MAX_UNDO_STEPS - 1)), this.draft()]);
    this.lastEditTag = '';
    this.draft.set(next);
    this.closeLostEditor();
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
        this.redo();
      } else {
        this.undo();
      }
    } else if (key === 'y') {
      event.preventDefault();
      this.redo();
    }
  }

  // ---------- choices ----------

  choose(change: Partial<MonsterChoices>, coalesceTag?: string): void {
    this.commit(draft => withChoices(draft, change), coalesceTag);
    this.closeLostEditor();
  }

  setRole(role: RoleId): void {
    if (role !== this.choices().role) {
      this.editingId.set(undefined);
    }
    this.choose({ role }); // even the current one, since that counts as picking it
  }

  setStyle(style: string): void {
    if (style !== this.choices().style) {
      this.editingId.set(undefined);
    }
    this.choose({ style }); // even the current one, since that counts as picking it
  }

  setCrIndex(index: number, coalesceTag?: string): void {
    const cr = CR_STEPS[Math.max(0, Math.min(CR_STEPS.length - 1, index))];
    this.choose({ cr }, coalesceTag);
  }

  // everything but the role, style and CR goes back to the usual
  startOver(): void {
    const { role, style, cr } = this.choices();
    this.editingId.set(undefined);
    this.commit(() => ({ ...newDraft({ role, style, cr }), spells: shuffleSpells(undefined) }));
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

  setNumber(key: 'hp' | 'ac', input: HTMLInputElement): void {
    const value = Math.round(input.valueAsNumber);
    this.edit({ [key]: value > 0 ? value : undefined });
    input.value = String(this.stats()[key]);
  }

  setInitiative(input: HTMLInputElement): void {
    const trimmed = input.value.trim();
    const value = Math.round(input.valueAsNumber);
    this.edit({ initiative: trimmed && Number.isFinite(value) ? value : undefined });
    input.value = String(this.stats().initiative);
  }

  setSpeed(input: HTMLInputElement): void {
    this.edit({ speed: input.value.trim() || undefined });
    input.value = this.stats().speed;
  }

  setScore(ability: Ability, input: HTMLInputElement): void {
    const value = Math.round(input.valueAsNumber);
    const scores = { ...this.draft().edits.scores };
    delete scores[ability];
    if (value > 0) {
      scores[ability] = Math.min(30, value);
    }
    this.edit({ scores: Object.keys(scores).length ? scores : undefined });
    input.value = String(this.stats().scores[ability]);
  }

  toggleSave(ability: Ability): void {
    const saves = this.stats().saves;
    this.edit({ saves: saves.includes(ability) ? saves.filter(save => save !== ability) : ABILITIES.filter(key => key === ability || saves.includes(key)) });
  }

  listText(key: ListField): string {
    return this.stats()[key].map(value => (key === 'skills' ? titleCase(value) : capitalize(value))).join(', ');
  }

  setList(key: ListField, input: HTMLInputElement): void {
    const values = splitList(input.value);
    // notes in parentheses keep their capitals
    this.edit({ [key]: key === 'languages' ? values : values.map(value => value.replace(/^[^(]+/, type => type.toLowerCase())) });
    input.value = this.listText(key);
  }

  readonly unknownSkills = computed(() => this.stats().skills.filter(skill => !(skill in SKILL_ABILITIES)).map(skill => titleCase(skill)));

  // ---------- abilities ----------

  // 'Snare {@recharge 5}' -> 'Snare (Recharge 5-6)'
  nameOf(ability: NewAbility): string {
    return plainText(ability.name);
  }

  // 'Slowing Hex: halves Speed and stops Reactions'
  describe(ability: NewAbility): string {
    const about = templateOf(ability)?.about;
    return about ? `${this.nameOf(ability)}: ${about}` : this.nameOf(ability);
  }

  textOf(ability: DraftAbility): string {
    return abilityText(ability, this.draft());
  }

  updateAbility(id: number, change: (ability: DraftAbility, draft: MonsterDraft) => DraftAbility): void {
    this.commit(draft => ({
      ...draft,
      abilities: draft.abilities.map(ability => (ability.id === id ? change(ability, draft) : ability))
    }));
  }

  rename(id: number, input: HTMLInputElement): void {
    const trimmed = input.value.trim();
    if (trimmed) {
      this.updateAbility(id, ability => ({ ...ability, name: trimmed }));
    }
    const current = this.draft().abilities.find(ability => ability.id === id);
    if (current) {
      input.value = current.name;
    }
  }

  setKind(id: number, kind: AbilityKind): void {
    this.updateAbility(id, ability => ({ ...ability, kind }));
  }

  setText(id: number, text: string): void {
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

  // inserts a scaling {@tag} pre-filled with the monster's current numbers at the textarea cursor
  insertTag(id: number, kind: InsertTag, textarea: HTMLTextAreaElement): void {
    const draft = this.draft();
    const basis = draftBasis(draft);
    const dc = saveDc(basis) + this.style().dc;
    const hit = attackBonus(basis);
    const perRound = baselineFor(draft.choices.cr).damage * this.style().damage * this.rank().damage;
    const snippet =
      kind === 'hit'
        ? `{@hit ${hit}}`
        : kind === 'dc'
          ? `{@dc ${dc}}`
          : kind === 'damage'
            ? damageText(perRound * 0.5, 8)
            : `{@actSave Dexterity} {@dc ${dc}}, one creature within 30 feet. {@actSaveFail} `;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const next = `${textarea.value.slice(0, start)}${snippet}${textarea.value.slice(end)}`;
    textarea.value = next;
    textarea.focus();
    textarea.setSelectionRange(start + snippet.length, start + snippet.length);
    this.setText(id, next);
  }

  toggleRecharge(id: number, input: HTMLInputElement): void {
    const hasRecharge = /\s*\{@recharge[^}]*\}/.test(input.value);
    const next = hasRecharge ? input.value.replace(/\s*\{@recharge[^}]*\}/, '').trim() : `${input.value.trim()} {@recharge 5}`.trim();
    input.value = next;
    this.rename(id, input);
  }

  swapOptions(ability: DraftAbility): NewAbility[] {
    return swapOptions(ability, this.draft());
  }

  swap(id: number, option: NewAbility): void {
    this.updateAbility(id, () => ({ ...option, id }));
  }

  readonly addMenus = computed(() => {
    const { abilities } = this.draft();
    return [
      { label: 'Trait', options: newTraits(abilities) },
      { label: 'Odd Feature', options: newOddFeatures(abilities) }
    ];
  });

  add(option: NewAbility): void {
    this.commit(draft => ({ ...draft, abilities: [...draft.abilities, { ...option, id: nextAbilityId(draft.abilities) }] }));
  }

  // focusing the button that opened the monsters brings the page back to it
  hidePicker(): void {
    this.showPicker.set(false);
    this.pickerButton()?.nativeElement.focus();
  }

  addBlank(): void {
    const id = nextAbilityId(this.draft().abilities);
    this.commit(draft => ({
      ...draft,
      abilities: [...draft.abilities, withText({ id, kind: 'action', name: 'New Ability' }, '', draft)]
    }));
    this.editingId.set(id);
  }

  addBorrowed(ability: BorrowableAbility): void {
    this.commit(draft => ({ ...draft, abilities: [...draft.abilities, borrow(ability, nextAbilityId(draft.abilities))] }));
  }

  removeAbility(id: number): void {
    this.commit(draft => ({ ...draft, abilities: draft.abilities.filter(ability => ability.id !== id) }));
    this.closeLostEditor();
  }

  // a new ability can get the id of one that's gone, and shouldn't open in its place
  private closeLostEditor(): void {
    if (!this.abilities().some(ability => ability.id === this.editingId())) {
      this.editingId.set(undefined);
    }
  }

  // swaps with the nearest visible neighbor of the same kind, since each kind has its own section
  moveAbility(id: number, step: 1 | -1): void {
    const neighbor = this.neighborOf(id, step);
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

  neighborOf(id: number, step: 1 | -1): DraftAbility | undefined {
    const kind = this.abilities().find(ability => ability.id === id)?.kind;
    const siblings = this.abilities().filter(ability => ability.kind === kind);
    return siblings[siblings.findIndex(ability => ability.id === id) + step];
  }

  // ---------- spells ----------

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

  readonly hasSpellChanges = computed(() => {
    const { seed, levels, added, onlyAdded } = this.draft().spells ?? {};
    return seed !== undefined || Object.keys(levels ?? {}).length > 0 || !!added?.length || !!onlyAdded;
  });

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

  syncSpellBucket(name: string, bucket: HTMLSelectElement): void {
    const match = this.allSpells().find(spell => spell.name.toLowerCase() === name.trim().toLowerCase());
    if (match) {
      bucket.value = match.level === '0' ? 'At will' : '1/day each';
    }
  }

  addCustomSpell(name: string, bucket: HTMLSelectElement): void {
    const typed = name.trim();
    if (!typed) {
      return;
    }
    // normalize casing when it matches a known spell
    const match = this.allSpells().find(spell => spell.name.toLowerCase() === typed.toLowerCase());
    const label = bucket.value as SpellBucket;
    this.commit(draft => ({ ...draft, spells: addSpell(draft.spells, match?.name ?? typed, label) }));
  }

  shuffleSpells(): void {
    this.commit(draft => ({ ...draft, spells: shuffleSpells(draft.spells) }));
  }

  resetSpells(): void {
    this.commit(draft => ({ ...draft, spells: undefined }));
  }

  swapSpell({ name, level }: SpellPick): void {
    const plan = this.spellPlan();
    if (plan) {
      this.commit(draft => ({ ...draft, spells: swapSpell(plan, { name, level }) }));
    }
  }

  removeSpell(pick: SpellPick): void {
    const plan = this.spellPlan();
    if (plan) {
      this.commit(draft => ({ ...draft, spells: removeSpell(plan, pick) }));
    }
  }

  // ---------- keeping it ----------

  save(): void {
    const draft = this.draft();
    const name = draft.choices.name.trim();
    if (!name) {
      return;
    }
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const entry: SavedMonster = { id, draft };
    this.saved.update(list => {
      const sameName = list.findIndex(other => other.draft.choices.name.trim().toLowerCase() === name.toLowerCase());
      return sameName < 0 ? [entry, ...list] : list.map((other, i) => (i === sameName ? { ...entry, id: other.id } : other));
    });
  }

  readonly isSaved = computed(() => {
    const current = JSON.stringify(this.draft());
    return this.saved().some(entry => JSON.stringify(entry.draft) === current);
  });

  open(entry: SavedMonster): void {
    this.editingId.set(undefined);
    this.commit(() => entry.draft);
  }

  remove(id: string): void {
    this.saved.update(list => list.filter(entry => entry.id !== id));
  }

  // 'Elite Guard', or just 'Guard' for a normal one
  styleName(choices: MonsterChoices): string {
    const rank = rankOf(choices);
    return [rank.id === 'normal' ? '' : rank.name, styleOf(choices).name].filter(Boolean).join(' ');
  }

  copyText(): void {
    this.clipboard.copy(monsterToText(createMonster(this.draft(), { keepDice: true }), this.choices().named), 'text');
  }

  copyJson(): void {
    this.clipboard.copy(monsterToJson(this.raw()), 'json');
  }
}
