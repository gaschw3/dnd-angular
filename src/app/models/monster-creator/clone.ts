import { Action, DamageEntry, MonsterSpeed, RawMonster } from 'src/app/models/monster';
import { abilityModifier } from 'src/app/shared/helpers/format.utils';
import { getProficiencyBonus } from 'src/app/shared/helpers/monster/monster.utils';
import { isBaselineCr } from './baseline';
import { mapEntryText } from './entry-text';
import { CREATURE_TYPES, defaultsFor } from './kinds';
import { isNamed, selfReplacer } from './names';
import { styleOf } from './roles';
import { originSpells } from './spells';
import { HIT_DICE, SKILL_ABILITIES, combatNumbers, usualAc, usualHp, usualInitiative, usualScores } from './stats';
import {
  ABILITIES,
  ABILITY_KINDS,
  ALIGNMENT_CODES,
  Ability,
  AbilityKind,
  AddedSpell,
  DEFENSE_KEYS,
  DefenseKey,
  DraftAbility,
  MonsterChoices,
  MonsterDraft,
  MonsterOrigin,
  Scores,
  SpellBucket,
  SpellListId,
  StyleId
} from './types';

function primaryType(type: RawMonster['type']): string {
  const base = type && typeof type === 'object' ? type.type : type;
  const first = typeof base === 'string' ? base : base?.choose?.[0];
  const lower = first?.toLowerCase() ?? '';
  return CREATURE_TYPES.includes(lower) ? lower : 'humanoid';
}

function alignmentCode(alignment: RawMonster['alignment']): string {
  if (!alignment?.length || !alignment.every((part): part is string => typeof part === 'string')) {
    return 'N';
  }
  const code = alignment.join('').toUpperCase();
  return ALIGNMENT_CODES.has(code) ? code : 'N';
}

function formatRawSpeed(speed: MonsterSpeed): string {
  return Object.entries(speed)
    .map(([kind, value]) => {
      const prefix = kind === 'walk' ? '' : `${kind} `;
      return typeof value === 'object' ? `${prefix}${value.number}${value.condition ? ` ${value.condition}` : ''}` : `${prefix}${value}`;
    })
    .join(', ');
}

// { resist: ['cold', 'fire'], note: 'from nonmagical attacks' } -> 'cold (from nonmagical attacks)' and the same for fire
function defenseList(list: DamageEntry[] | undefined): string[] {
  return (list ?? []).flatMap(entry => {
    if (typeof entry === 'string') {
      return [entry.toLowerCase()];
    }
    if (entry.special) {
      return [entry.special];
    }
    const note = entry.note?.replace(/^\((.*)\)$/, '$1');
    const types = DEFENSE_KEYS.flatMap(key => entry[key] ?? []);
    return types.map(type => `${type.toLowerCase()}${note ? ` (${note})` : ''}`);
  });
}

const CASTING_ABILITIES: Readonly<Record<string, Ability>> = { intelligence: 'int', wisdom: 'wis', charisma: 'cha' };

function castingOf(raw: RawMonster): { ability?: Ability; dc?: number } {
  const header = (raw.spellcasting?.[0].headerEntries ?? []).join(' ');
  const ability = /Intelligence|Wisdom|Charisma/i.exec(header)?.[0];
  const dc = /save {@dc (\d+)}/.exec(header)?.[1];
  return { ability: ability ? CASTING_ABILITIES[ability.toLowerCase()] : undefined, dc: dc ? Number(dc) : undefined };
}

function inferSpellList(raw: RawMonster, type: string, ability?: Ability): SpellListId {
  if (!raw.spellcasting?.length) {
    return 'none';
  }
  if (ability === 'wis') {
    return type === 'beast' || type === 'plant' || type === 'fey' || type === 'elemental' ? 'primal' : 'divine';
  }
  return 'arcane';
}

function inferMainAbility(raw: RawMonster, spellList: SpellListId): Ability {
  const candidates: Ability[] = spellList !== 'none' ? ['int', 'wis', 'cha', 'str', 'dex'] : ['str', 'dex', 'int', 'wis', 'cha'];
  return candidates.reduce((best, ability) => ((raw[ability] ?? 10) > (raw[best] ?? 10) ? ability : best), candidates[0]);
}

function inferStyle(raw: RawMonster, spellList: SpellListId, mainAbility: Ability): StyleId {
  if (spellList !== 'none' && (mainAbility === 'int' || mainAbility === 'wis' || mainAbility === 'cha')) {
    return 'blaster';
  }
  const walk = typeof raw.speed.walk === 'number' ? raw.speed.walk : (raw.speed.walk?.number ?? 0);
  if (raw.speed.fly || walk >= 40) {
    return 'hit-and-run';
  }
  if ((raw.dex ?? 10) > (raw.str ?? 10)) {
    return 'ambusher';
  }
  return 'guard';
}

function spellBucketOf(label: string): SpellBucket {
  if (/at will|cantrip/i.test(label)) {
    return 'At will';
  }
  if (/^3\s*\/\s*day/i.test(label)) {
    return '3/day each';
  }
  if (/^2\s*\/\s*day/i.test(label)) {
    return '2/day each';
  }
  return '1/day each';
}

// '{@spell Fireball} (level 5 version)' -> the name and the note
function readSpell(raw: string): { name: string; note?: string } {
  const [, name, note] = /{@spell ([^|}]+)[^}]*}\s*(\(.+\))?/.exec(raw) ?? /^([^(]+?)\s*(\(.+\))?$/.exec(raw) ?? [];
  return { name: (name ?? raw).trim(), ...(note ? { note } : {}) };
}

function extractSpells(raw: RawMonster): AddedSpell[] | undefined {
  if (!raw.spellcasting?.length) {
    return undefined;
  }
  const seen = new Set<string>();
  const added: AddedSpell[] = [];
  for (const casting of raw.spellcasting) {
    for (const row of casting.rows ?? []) {
      const label = spellBucketOf(row.label);
      for (const spell of row.spells) {
        const { name, note } = readSpell(spell);
        const key = name.toLowerCase();
        if (name && !seen.has(key)) {
          seen.add(key);
          added.push({ name, label, ...(note ? { note } : {}) });
        }
      }
    }
  }
  return added.length ? added : undefined;
}

// one of its sizes, preferably the one its Hit Dice are for
function sizeOf({ size, hp }: RawMonster): string {
  const sizes = size.filter(code => code in HIT_DICE);
  const die = 'formula' in hp ? Number(/d(\d+)/.exec(hp.formula)?.[1]) : undefined;
  return sizes.find(code => HIT_DICE[code] === die) ?? sizes[0] ?? 'M';
}

function acOf([ac]: RawMonster['ac']): number | undefined {
  if (typeof ac === 'number') {
    return ac;
  }
  return ac && 'ac' in ac ? ac.ac : undefined;
}

function originOf(
  raw: RawMonster,
  choices: MonsterChoices,
  { ability: casting, dc }: { ability?: Ability; dc?: number },
  spells?: AddedSpell[]
): MonsterOrigin {
  const proficiency = getProficiencyBonus(choices.cr);
  const scoreOf = (ability: Ability) => raw[ability] ?? 10;
  // how many proficiency bonuses a save or skill has on top of the score
  const timesOf = (bonus: string, ability: Ability) => (Number.parseInt(bonus, 10) - abilityModifier(scoreOf(ability))) / proficiency;

  const usual = usualScores(choices, casting);
  const hp = 'average' in raw.hp ? raw.hp.average : undefined;
  const ac = acOf(raw.ac);
  const initiative = raw.initiative ?? abilityModifier(scoreOf('dex'));
  const styleDc = styleOf(choices).dc;
  const defenses = Object.fromEntries(DEFENSE_KEYS.map(key => [key, defenseList(raw[key])])) as Record<DefenseKey, string[]>;
  return {
    hp: hp ? hp / usualHp(choices) : 1,
    ac: ac === undefined ? 0 : ac - usualAc(choices),
    scores: Object.fromEntries(ABILITIES.map(ability => [ability, scoreOf(ability) - usual[ability]])) as Scores,
    initiative: (initiative - usualInitiative(choices, scoreOf('dex'))) / proficiency,
    saves: Object.fromEntries(
      ABILITIES.flatMap(ability => {
        const bonus = raw.save?.[ability];
        return bonus ? [[ability, timesOf(bonus, ability)]] : [];
      })
    ),
    skills: Object.fromEntries(
      Object.entries(raw.skill ?? {})
        .filter(([skill]) => skill in SKILL_ABILITIES)
        .map(([skill, bonus]) => [skill, timesOf(bonus, SKILL_ABILITIES[skill])])
    ),
    casting,
    spellDc: casting && dc ? dc - (8 + proficiency + abilityModifier(scoreOf(casting)) + styleDc) : -styleDc,
    ...(spells ? { spellList: choices.spellList, spells } : {}),
    speed: formatRawSpeed(raw.speed),
    senses: (raw.senses ?? []).map(sense => sense.toLowerCase()),
    languages: [...(raw.languages ?? [])],
    ...defenses
  };
}

// Copies a bestiary monster. Its numbers match the original at its own CR, and scale from there when the CR, role, style or rank changes.
export function draftFromMonster(raw: RawMonster): MonsterDraft {
  const lists = ABILITY_KINDS.map(kind => [kind, raw[kind] ?? []] as [AbilityKind, Action[]]);
  const headers = (raw.spellcasting ?? []).map(({ headerEntries }) => headerEntries);
  const type = primaryType(raw.type);
  const casting = castingOf(raw);
  const spellList = inferSpellList(raw, type, casting.ability);
  const mainAbility = inferMainAbility(raw, spellList);
  const choices: MonsterChoices = {
    name: raw.name,
    named: isNamed(raw.name, JSON.stringify([lists, headers])),
    style: inferStyle(raw, spellList, mainAbility),
    stylePicked: true,
    cr: isBaselineCr(raw.cr) ? raw.cr : '1',
    rank: raw.legendary?.length ? 'boss' : 'normal',
    size: sizeOf(raw),
    type,
    alignment: alignmentCode(raw.alignment),
    mainAbility,
    natural: !!defaultsFor({ type }).natural,
    spellList
  };
  const origin = originOf(raw, choices, casting, extractSpells(raw));
  const draft: MonsterDraft = { choices, edits: {}, origin, abilities: [], spells: originSpells(origin) };

  const generic = selfReplacer(raw.name, JSON.stringify(lists));
  const { basis } = combatNumbers(draft);
  const abilities = lists
    .flatMap(([kind, items]) => items.filter(item => item.name && item.entries?.length).map(item => ({ kind, item })))
    .map(
      ({ kind, item }, i): DraftAbility => ({
        id: i + 1,
        kind,
        name: item.name,
        text: { entries: item.entries.map(entry => mapEntryText(entry, generic)), basis }
      })
    );
  return { ...draft, abilities };
}
