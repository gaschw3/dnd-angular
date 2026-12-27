import { Entry } from 'src/app/models/entry';
import { Action, DamageEntry, RawMonster, Spellcasting } from 'src/app/models/monster';
import { abilityModifier, capitalize, formatBonus } from 'src/app/shared/helpers/format.utils';
import { getProficiencyBonus } from 'src/app/shared/helpers/monster/monster.utils';
import { abilityEntries, fillSelf, starterAbilities, usualAbility, usualSpellList, withUsualTraits } from './abilities';
import { saveDc } from './baseline';
import { mapEntryText } from './entry-text';
import { defaultsFor, kindById } from './kinds';
import { LEGENDARY_ACTION_USES } from './legendary';
import { roleById, styleOf } from './roles';
import { SpellPick, SpellPlan, spellRows } from './spells';
import { ABILITY_NAMES, MonsterStats, SKILL_ABILITIES, castingAbility, castingBasis, fillName, hpFormula, monsterStats, parseSpeed } from './stats';
import { Ability, AbilityKind, MonsterChoices, MonsterDraft, SELF } from './types';

export const BREW_SOURCE = 'BREW';

const spellTag = ({ name, note }: SpellPick): string => `{@spell ${name}}${note ? ` ${note}` : ''}`;

// undefined when it doesn't cast spells
export function spellPlan({ choices, spells }: MonsterDraft): SpellPlan | undefined {
  const { cr, rank, spellList: list, spellTheme: theme } = choices;
  const { spells: use, fullCaster } = styleOf(choices);
  return list !== 'none' && rank !== 'minion' ? { use, list, cr, fullCaster, theme, spells } : undefined;
}

function spellcasting(draft: MonsterDraft, stats: MonsterStats): Spellcasting[] {
  const plan = spellPlan(draft);
  const rows = plan ? spellRows(plan) : [];
  if (!rows.length) {
    return [];
  }
  const dc = styleOf(draft.choices).dc + (draft.origin?.spellDc ?? 0);
  const ability = castingAbility(draft.choices, stats.scores, draft.origin?.casting);
  return [
    {
      name: 'Spellcasting',
      headerEntries: [
        fillName(
          `The ${SELF} casts one of the following spells, using ${ABILITY_NAMES[ability]} as the spellcasting ability (spell save {@dc ${saveDc(castingBasis(draft, stats)) + dc}}):`,
          draft.choices
        )
      ],
      rows: rows.map(row => ({ label: row.label, spells: row.spells.map(spellTag) }))
    }
  ];
}

const optional = <T>(list: T[]): T[] | undefined => (list.length ? list : undefined);

type DefenseKey = 'resist' | 'immune' | 'vulnerable' | 'conditionImmune';

// 'cold (from nonmagical attacks)' and others with the same note go together, as the bestiary has them
function defenses(key: DefenseKey, list: readonly string[]): DamageEntry[] | undefined {
  const plain: string[] = [];
  const byNote = new Map<string, string[]>();
  for (const item of list) {
    const [, type, note] = /^(.+?)\s*\((.+)\)$/.exec(item) ?? [];
    if (note) {
      byNote.set(note, [...(byNote.get(note) ?? []), type]);
    } else {
      plain.push(item);
    }
  }
  const noted = [...byNote].map(([note, types]) => ({ [key]: types, note: key === 'conditionImmune' ? `(${note})` : note }));
  return optional<DamageEntry>([...plain, ...noted]);
}

// minions deal the same damage every time, so there's less to roll for a crowd
const flatDamage = (entries: Entry[]): Entry[] =>
  entries.map(entry => mapEntryText(entry, text => text.replace(/(\d+) \({@(?:damage|dice) [^}]+}\)/g, '$1')));

// Foundry's importer only reads damage that has dice, so text for it keeps them
export function createMonster(draft: MonsterDraft, { keepDice = false } = {}): RawMonster {
  const { choices, origin, abilities } = draft;
  const stats = monsterStats(draft);
  const proficiency = getProficiencyBonus(choices.cr);
  const modifier = (ability: Ability) => abilityModifier(stats.scores[ability]);
  // times is how many proficiency bonuses it gets
  const proficient = (ability: Ability, times = 1) => formatBonus(modifier(ability) + Math.round(proficiency * times));
  const skills = stats.skills.map(skill => skill.toLowerCase()).filter(skill => skill in SKILL_ABILITIES);

  const actionsOf = (kind: AbilityKind): Action[] | undefined =>
    optional(
      abilities
        .filter(ability => ability.kind === kind)
        .flatMap(ability => {
          const entries = abilityEntries(ability, draft, stats);
          if (!entries?.length) {
            return [];
          }
          const isFlat = choices.rank === 'minion' && !keepDice;
          return [{ name: ability.name, entries: fillSelf(isFlat ? flatDamage(entries) : entries, choices) }];
        })
    );

  const legendary = actionsOf('legendary');
  const monster: RawMonster = {
    name: choices.name.trim() || 'Unnamed Monster',
    source: BREW_SOURCE,
    cr: choices.cr,
    size: [choices.size],
    type: choices.type,
    alignment: [...choices.alignment],
    ac: [stats.ac],
    hp: { average: stats.hp, formula: hpFormula(stats.hp, choices.size, stats.scores.con) },
    speed: parseSpeed(stats.speed),
    initiative: stats.initiative !== modifier('dex') ? stats.initiative : undefined,
    ...stats.scores,
    save: stats.saves.length ? Object.fromEntries(stats.saves.map(ability => [ability, proficient(ability, origin?.saves[ability])])) : undefined,
    skill: skills.length ? Object.fromEntries(skills.map(skill => [skill, proficient(SKILL_ABILITIES[skill], origin?.skills[skill])])) : undefined,
    senses: optional(stats.senses),
    passive: 10 + modifier('wis') + (skills.includes('perception') ? Math.round(proficiency * (origin?.skills['perception'] ?? 1)) : 0),
    languages: optional(stats.languages.map(capitalize)),
    resist: defenses('resist', stats.resist),
    immune: defenses('immune', stats.immune),
    vulnerable: defenses('vulnerable', stats.vulnerable),
    conditionImmune: defenses('conditionImmune', stats.conditionImmune),
    trait: actionsOf('trait'),
    spellcasting: optional(spellcasting(draft, stats)),
    action: actionsOf('action'),
    bonus: actionsOf('bonus'),
    reaction: actionsOf('reaction'),
    legendary,
    legendaryUses: legendary && String(LEGENDARY_ACTION_USES),
    hasToken: false
  };
  return Object.fromEntries(Object.entries(monster).filter(([, value]) => value !== undefined)) as unknown as RawMonster;
}

export function newDraft(choices: Partial<MonsterChoices> = {}): MonsterDraft {
  const role = roleById(choices.role ?? 'bastion');
  const style = choices.style ? styleOf({ role: role.id, style: choices.style }) : role.styles[0];
  const type = choices.type ?? 'humanoid';
  const full: MonsterChoices = {
    name: '',
    role: role.id,
    style: style.id,
    cr: '3',
    size: 'M',
    type,
    natural: !!defaultsFor({ type, kind: choices.kind, shape: choices.shape }).natural,
    spellTheme: kindById(choices.kind)?.spellTheme,
    alignment: 'N',
    mainAbility: style.mainAbilities[0],
    spellList: style.spellList,
    ...choices
  };
  full.spellList = choices.spellList ?? usualSpellList(full);
  full.mainAbility = choices.mainAbility ?? usualAbility(full);
  return { choices: full, edits: {}, abilities: withUsualTraits(starterAbilities(full), full) };
}
