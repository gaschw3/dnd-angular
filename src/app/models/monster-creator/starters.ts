import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { defaultsFor, kindById } from './kinds';
import { LEGENDARY_ACTIONS, LEGENDARY_ACTIONS_LISTED, LegendaryId } from './legendary';
import { RoleAttack, RoleAttacks, SPELL_ATTACKS, Style, styleOf } from './roles';
import { shapeById } from './shapes';
import { SIGNATURES, SignatureId } from './signatures';
import { spellThemeById } from './spell-themes';
import { castsSpells } from './stats';
import { fromTemplate } from './templates';
import { TraitId } from './traits';
import { DraftAbility, MonsterChoices, NewAbility } from './types';

// signature abilities that say the same as a trait
const SAME_AS_TRAIT: Partial<Record<SignatureId, TraitId>> = { quickEscape: 'nimbleEscape' };
const LIMITED_USE = /\/Day|@recharge/;

export const nextAbilityId = (abilities: readonly DraftAbility[]): number => Math.max(0, ...abilities.map(ability => ability.id)) + 1;

const plainName = ({ name }: Pick<DraftAbility, 'name'>): string => name.replace(/\s*[({].*/, '').toLowerCase();
export const hasNamesake = (abilities: readonly DraftAbility[], starter: Pick<DraftAbility, 'name'>): boolean =>
  abilities.some(ability => plainName(ability) === plainName(starter));

// the shape decides what it attacks with, and the style still decides what that does
function naturalAttacks(style: Style, shapeId?: string): RoleAttacks {
  const shape = shapeById(shapeId);
  if (!shape) {
    return style.natural;
  }
  const { share, plus = shape.attack.plus, effect = shape.attack.effect }: Partial<RoleAttack> = style.natural.melee ?? {};
  return { ...style.natural, melee: { ...shape.attack, share, plus, effect } };
}

export function usualAttacks({ style: styleId, spellList, spellTheme, natural, shape }: MonsterChoices): RoleAttacks {
  const style = styleOf({ style: styleId });
  const attacks = natural ? naturalAttacks(style, shape) : style.weapons;
  const isMagic = style.spellAttack || (style.fullCaster && spellList !== 'none');
  const theme = spellList === 'none' ? undefined : spellThemeById(spellTheme);
  return isMagic ? { ...attacks, ranged: { ...SPELL_ATTACKS[spellList], ...theme?.attack } } : attacks;
}

// minions don't last long enough to keep track of uses
export function usualSignatures(choices: MonsterChoices): SignatureId[] {
  const { traits = [] } = defaultsFor(choices);
  const fitting = styleOf(choices).signatures.filter(id => {
    const { only, needsSpells } = SIGNATURES[id];
    const sameTrait = SAME_AS_TRAIT[id];
    if (sameTrait && traits.includes(sameTrait)) {
      return false;
    }
    return (!only || only === (choices.natural ? 'natural' : 'weapons')) && (!needsSpells || castsSpells(choices));
  });
  const simple = choices.rank === 'minion' ? fitting.filter(id => !LIMITED_USE.test(SIGNATURES[id].name)) : [];
  return simple.length ? simple : fitting;
}

const pickFrom = <T>(list: readonly T[], random: () => number): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

export function firstSignature(choices: MonsterChoices, random: () => number = () => 0): SignatureId {
  const signatures = usualSignatures(choices);
  const better = [shapeById(choices.shape)?.signature, kindById(choices.kind)?.signature];
  return signatures.find(id => better.includes(id)) ?? pickFrom(signatures, random);
}

// an elite's second ability, of another kind if possible so that they don't compete for the same action
function extraSignature(choices: MonsterChoices, first: SignatureId, random: () => number = () => 0): SignatureId {
  const others = usualSignatures(choices).filter(id => id !== first);
  const differentKind = others.filter(id => SIGNATURES[id].kind !== SIGNATURES[first].kind);
  return pickFrom(differentKind.length ? differentKind : others, random);
}

export function usualLegendary(choices: MonsterChoices): LegendaryId[] {
  const attacks = usualAttacks(choices);
  return styleOf(choices).legendary.filter(id => {
    const { needs } = LEGENDARY_ACTIONS[id];
    return !needs || (needs === 'spells' ? castsSpells(choices) : attacks[needs]);
  });
}

// 'Legendary Resistance (2/Day)'
export function resistanceName(choices: MonsterChoices): string {
  const cr = getSortCr(choices.cr);
  const uses = choices.rank === 'elite' || cr < 5 ? 1 : cr < 11 ? 2 : 3;
  return `Legendary Resistance (${uses}/Day)`;
}

export const starterAttacks = ({ melee, ranged }: RoleAttacks) => [
  ...(melee ? [{ kind: 'action', slot: 'melee', name: melee.name } as const] : []),
  ...(ranged ? [{ kind: 'action', slot: 'ranged', name: ranged.name } as const] : [])
];

export const starterTraits = (choices: MonsterChoices): NewAbility[] =>
  (defaultsFor(choices).traits ?? []).map(id => fromTemplate('trait', id));

export function starterAbilities(choices: MonsterChoices, firstId = 1, random: () => number = () => 0): DraftAbility[] {
  const signature = firstSignature(choices, random);
  const starters: NewAbility[] = [
    { kind: 'action', slot: 'multiattack', name: 'Multiattack' },
    ...starterAttacks(usualAttacks(choices)),
    fromTemplate('signature', signature),
    ...rankAbilities(choices, signature, random)
  ];
  return starters.map((ability, i) => ({ id: firstId + i, ...ability }));
}

// what elites and bosses have on top of the usual
export function rankAbilities(choices: MonsterChoices, signature: SignatureId, random: () => number = () => 0): NewAbility[] {
  const resistance: NewAbility = { kind: 'trait', slot: 'resistance', name: resistanceName(choices) };
  switch (choices.rank) {
    case 'elite':
      return [fromTemplate('extra', extraSignature(choices, signature, random)), resistance];
    case 'boss':
      return [resistance, ...usualLegendary(choices).slice(0, LEGENDARY_ACTIONS_LISTED).map(id => fromTemplate('legendary', id))];
    default:
      return [];
  }
}
