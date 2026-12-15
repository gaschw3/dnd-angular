import { Signal, computed } from '@angular/core';

import { ATTACK_KINDS, CASTING_KINDS, CastingKind, SAVE_ABILITIES, Spell, spellSchool } from 'src/app/models/spell';
import { capitalize, matchesPhrase } from 'src/app/shared/helpers/format.utils';
import { QueryFilters, createQueryFilters, flagParam, listParam, textParam } from 'src/app/shared/list-page/query-filters';
import type { OptionGroup } from 'src/app/shared/multi-select-dropdown/multi-select-dropdown.component';

export const SCHOOL_OPTIONS = Object.values(spellSchool).map(school => ({ key: school.name.toLowerCase(), name: school.name }));

const CASTING_LABELS: Record<CastingKind, string> = {
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
  long: '1+ min'
};
export const CASTING_OPTIONS = CASTING_KINDS.map(key => ({ key, name: CASTING_LABELS[key] }));

export const DAMAGE_TYPES: readonly string[] = [
  'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic',
  'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'
];

// what the target's save or your attack roll is
const VERSUS_KEYS = [...SAVE_ABILITIES, ...ATTACK_KINDS];
export const VERSUS_OPTIONS = [
  ...SAVE_ABILITIES.map(key => ({ key, name: key, title: `${key} save` })),
  ...ATTACK_KINDS.map(key => ({ key, name: `${key} Attack`, title: `${key} spell attack` }))
];

const COMPONENT_KEYS = ['costly', 'consumed'] as const;
export const COMPONENT_OPTIONS: readonly { key: (typeof COMPONENT_KEYS)[number]; name: string; title: string }[] = [
  { key: 'costly', name: 'Costly', title: 'Needs a material worth 1 GP or more' },
  { key: 'consumed', name: 'Consumed', title: 'Uses up its material' }
];

const parseLevel = (part: string) => {
  const level = Number(part);
  return Number.isInteger(level) && level >= 0 && level <= 9 ? level : null;
};

const oneOf = <T extends string>(choices: readonly T[]) => (part: string) =>
  choices.find(choice => choice.toLowerCase() === part.toLowerCase());

// 'Cleric (Life)' -> 'Cleric'
export const subclassParent = (subclass: string) => subclass.split(' (')[0];

// 'Cleric (Life)' -> 'Life' under 'Cleric'
export const subclassGroup = (subclass: string): OptionGroup => {
  const group = subclassParent(subclass);
  return { group, label: subclass.slice(group.length + 2, -1) };
};

function spellFilterDefinitions() {
  return {
    classes: listParam(capitalize),
    subclasses: listParam(),
    levels: listParam(parseLevel, { sort: (left, right) => left - right }),
    schools: listParam(oneOf(SCHOOL_OPTIONS.map(school => school.key))),
    time: listParam(oneOf(CASTING_KINDS)),
    damage: listParam(oneOf(DAMAGE_TYPES)),
    vs: listParam(oneOf(VERSUS_KEYS)),
    conditions: listParam(capitalize),
    components: listParam(oneOf(COMPONENT_KEYS)),
    sources: listParam(),
    conc: flagParam(),
    ritual: flagParam(),
    modified: flagParam(),
    caius: flagParam(),
    name: textParam(),
    text: textParam()
  };
}

export interface SpellFilterSet {
  readonly filters: QueryFilters<ReturnType<typeof spellFilterDefinitions>>;
  readonly moreCount: Signal<number>; // choices made in the More Filters row
  // reads the filter signals, so call it inside a computed
  apply(spells: readonly Spell[]): Spell[];
}

const matchesAny = <T>(chosen: readonly T[], values: readonly T[]) => !chosen.length || values.some(value => chosen.includes(value));

// kept in the URL; call in an injection context
export function createSpellFilters(): SpellFilterSet {
  const filters = createQueryFilters(spellFilterDefinitions(), {
    // choosing classes drops subclasses of any other class
    normalize: values => ({
      ...values,
      subclasses: values.classes.length
        ? values.subclasses.filter(subclass => values.classes.includes(subclassParent(subclass)))
        : values.subclasses
    })
  });
  const { values } = filters;

  return {
    filters,
    moreCount: computed(() =>
      [values.damage(), values.vs(), values.conditions(), values.components(), values.sources()].reduce((sum, chosen) => sum + chosen.length, 0)
    ),
    apply(spells) {
      const subclasses = values.subclasses();
      // a chosen subclass stands in for its class, leaving just the subclass's own spells
      const wholeClasses = values.classes().filter(className => !subclasses.some(subclass => subclassParent(subclass) === className));
      const anyClass = !wholeClasses.length && !subclasses.length;
      const levels = values.levels();
      const schools = values.schools();
      const castingKinds = values.time();
      const damageTypes = values.damage();
      const versus = values.vs();
      const conditions = values.conditions();
      const components = values.components();
      const sources = values.sources();
      const onlyConcentration = values.conc();
      const onlyRitual = values.ritual();
      const onlyModified = values.modified();
      const onlyCaius = values.caius();
      const nameTerm = values.name().trim().toLowerCase();
      const fullText = values.text();

      return spells.filter(
        spell =>
          (anyClass ||
            spell.classes.some(className => wholeClasses.includes(className)) ||
            spell.subclasses.some(subclass => subclasses.includes(subclass))) &&
          (!levels.length || levels.includes(Number(spell.level))) &&
          (!schools.length || schools.includes((spell.school?.name || '').toLowerCase())) &&
          matchesAny(castingKinds, spell.castingKinds) &&
          matchesAny(damageTypes, spell.damageTypes) &&
          (!versus.length || spell.saves.some(s => versus.includes(s)) || spell.attacks.some(a => versus.includes(a))) &&
          matchesAny(conditions, spell.conditions) &&
          components.every(key => spell.material[key]) &&
          (!sources.length || sources.includes(spell.source)) &&
          (!onlyConcentration || spell.concentration) &&
          (!onlyRitual || spell.ritual) &&
          (!onlyModified || !!spell.change) &&
          (!onlyCaius || spell.hasCaiusNotes) &&
          (!nameTerm || spell.name.toLowerCase().includes(nameTerm)) &&
          matchesPhrase(spell.searchText, fullText)
      );
    }
  };
}
