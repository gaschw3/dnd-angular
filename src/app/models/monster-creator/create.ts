import { Entry } from 'src/app/models/entry';
import { Action, DamageEntry, RawMonster, Spellcasting } from 'src/app/models/monster';
import { abilityModifier, capitalize, formatBonus } from 'src/app/shared/helpers/format.utils';
import { getProficiencyBonus } from 'src/app/shared/helpers/monster/monster.utils';
import { abilityEntries } from './ability-text';
import { saveDc } from './baseline';
import { withUsualChoices, withUsualTraits } from './choices';
import { mapEntryText } from './entry-text';
import { LEGENDARY_ACTION_USES } from './legendary';
import { fillName, fillSelf } from './names';
import { rankOf } from './ranks';
import { ROLES, styleOf } from './roles';
import { SpellPick, SpellPlan, shuffleSpells, spellRows } from './spells';
import { starterAbilities } from './starters';
import { ABILITY_NAMES, MonsterStats, SKILL_ABILITIES, castingAbility, castingBasis, castsSpells, hpFormula, monsterStats, parseSpeed } from './stats';
import { Ability, AbilityKind, DEFENSE_KEYS, DefenseKey, MonsterChoices, MonsterDraft, SELF } from './types';

const BREW_SOURCE = 'BREW';

const spellTag = ({ name, note }: SpellPick): string => `{@spell ${name}}${note ? ` ${note}` : ''}`;

// undefined when it doesn't cast spells
export function spellPlan({ choices, spells }: MonsterDraft): SpellPlan | undefined {
  const { cr, spellList: list, spellTheme: theme } = choices;
  const { spells: use, fullCaster } = styleOf(choices);
  return castsSpells(choices) ? { use, list: list as Exclude<typeof list, 'none'>, cr, fullCaster, theme, spells } : undefined;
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

const allDefenses = (stats: MonsterStats): Pick<RawMonster, DefenseKey> =>
  Object.fromEntries(DEFENSE_KEYS.map(key => [key, defenses(key, stats[key])]));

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
    ...allDefenses(stats),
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

export function newDraft(choices: Partial<MonsterChoices> = {}, random: () => number = () => 0): MonsterDraft {
  const full = withUsualChoices({ name: '', style: ROLES[0].styles[0].id, cr: '3', rank: 'normal', size: 'M', type: 'humanoid', alignment: 'N', ...choices });
  return { choices: full, edits: {}, abilities: withUsualTraits(starterAbilities(full, 1, random), full) };
}

export const freshDraft = (choices: Partial<MonsterChoices> = {}): MonsterDraft => ({
  ...newDraft(choices, Math.random),
  spells: shuffleSpells(undefined)
});

// 'Elite Guard', or just 'Guard' for a normal one
export function styleName(choices: Pick<MonsterChoices, 'style' | 'rank'>): string {
  const rank = rankOf(choices);
  return [rank.id === 'normal' ? '' : rank.name, styleOf(choices).name].filter(Boolean).join(' ');
}
