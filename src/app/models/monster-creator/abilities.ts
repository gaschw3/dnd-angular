import { Entry, isEntryObject } from 'src/app/models/entry';
import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { attackBonus, baselineFor, saveDc } from './baseline';
import { damageText } from './dice';
import { mapEntryText } from './entry-text';
import { defaultsFor, kindById } from './kinds';
import { LEGENDARY_ACTIONS, LEGENDARY_ACTIONS_LISTED, LegendaryId, STYLE_LEGENDARY } from './legendary';
import { ODD_FEATURES, ODD_FEATURE_IDS, OddFeatureId } from './odd-features';
import { Rank, rankOf } from './ranks';
import { replaceNoun, replaceProperName, rescaleEntries } from './rescale';
import { RoleAttack, RoleAttacks, SPELL_ATTACKS, Style, roleById, styleOf } from './roles';
import { shapeById } from './shapes';
import { SIGNATURES, SignatureId } from './signatures';
import { spellThemeById } from './spell-themes';
import { MENTAL, MonsterStats, castingBasis, draftBasis, fillName, properNames, selfName, templateOf } from './stats';
import { TRAITS, TRAIT_IDS, TraitId } from './traits';
import { Ability, DraftAbility, MonsterChoices, MonsterDraft, MonsterOrigin, NewAbility, NumberBasis, SELF, SpellListId, StarterSlot } from './types';

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four'];
const MIN_SPLIT_DAMAGE = 8;

// signature abilities that say the same as a trait
const SAME_AS_TRAIT: Partial<Record<SignatureId, TraitId>> = { quickEscape: 'nimbleEscape' };
const LIMITED_USE = /\/Day|@recharge/;

export const nextAbilityId = (abilities: readonly DraftAbility[]): number => Math.max(0, ...abilities.map(ability => ability.id)) + 1;

// the shape decides what it attacks with, and the style still decides what that does
function naturalAttacks(style: Style, shapeId?: string): RoleAttacks {
  const shape = shapeById(shapeId);
  if (!shape) {
    return style.natural;
  }
  const { share, plus = shape.attack.plus, effect = shape.attack.effect }: Partial<RoleAttack> = style.natural.melee ?? {};
  return { ...style.natural, melee: { ...shape.attack, share, plus, effect } };
}

export function usualAttacks({ role, style: styleId, spellList, spellTheme, natural, shape }: MonsterChoices): RoleAttacks {
  const style = styleOf({ role, style: styleId });
  const attacks = natural ? naturalAttacks(style, shape) : style.weapons;
  const isMagic = style.spellAttack || (style.fullCaster && spellList !== 'none');
  const theme = spellList === 'none' ? undefined : spellThemeById(spellTheme);
  return isMagic ? { ...attacks, ranged: { ...SPELL_ATTACKS[spellList], ...theme?.attack } } : attacks;
}

const castsSpells = (choices: MonsterChoices): boolean => choices.spellList !== 'none' && choices.rank !== 'minion';

// minions don't last long enough to keep track of uses
function usualSignatures(choices: MonsterChoices): SignatureId[] {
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

function firstSignature(choices: MonsterChoices): SignatureId {
  const signatures = usualSignatures(choices);
  const better = [shapeById(choices.shape)?.signature, kindById(choices.kind)?.signature];
  return signatures.find(id => better.includes(id)) ?? signatures[0];
}

// an elite's second ability, of another kind if possible so that they don't compete for the same action
function extraSignature(choices: MonsterChoices, first: SignatureId): SignatureId {
  const others = usualSignatures(choices).filter(id => id !== first);
  return others.find(id => SIGNATURES[id].kind !== SIGNATURES[first].kind) ?? others[0];
}

function usualLegendary(choices: MonsterChoices): LegendaryId[] {
  const attacks = usualAttacks(choices);
  return STYLE_LEGENDARY[choices.style].filter(id => {
    const { needs } = LEGENDARY_ACTIONS[id];
    return !needs || (needs === 'spells' ? castsSpells(choices) : attacks[needs]);
  });
}

// 'Legendary Resistance (2/Day)'
function resistanceName(choices: MonsterChoices): string {
  const cr = getSortCr(choices.cr);
  const uses = choices.rank === 'elite' || cr < 5 ? 1 : cr < 11 ? 2 : 3;
  return `Legendary Resistance (${uses}/Day)`;
}

const starterSignature = (id: SignatureId, slot: 'signature' | 'extra' = 'signature') =>
  ({ slot, signatureId: id, kind: SIGNATURES[id].kind, name: SIGNATURES[id].name }) as const;
const starterLegendary = (id: LegendaryId) => ({ slot: 'legendary', legendaryId: id, kind: 'legendary', name: LEGENDARY_ACTIONS[id].name }) as const;
const starterAttacks = ({ melee, ranged }: RoleAttacks) => [
  ...(melee ? [{ kind: 'action', slot: 'melee', name: melee.name } as const] : []),
  ...(ranged ? [{ kind: 'action', slot: 'ranged', name: ranged.name } as const] : [])
];

const creatureTrait = (id: TraitId) => ({ slot: 'trait', traitId: id, kind: TRAITS[id].kind, name: TRAITS[id].name }) as const;
const starterTraits = (choices: MonsterChoices) => (defaultsFor(choices).traits ?? []).map(creatureTrait);

export function starterAbilities(choices: MonsterChoices, firstId = 1): DraftAbility[] {
  const signature = firstSignature(choices);
  const starters: Omit<DraftAbility, 'id'>[] = [
    { kind: 'action', slot: 'multiattack', name: 'Multiattack' },
    ...starterAttacks(usualAttacks(choices)),
    starterSignature(signature),
    ...rankAbilities(choices, signature)
  ];
  return starters.map((ability, i) => ({ id: firstId + i, ...ability }));
}

// what elites and bosses have on top of the usual
function rankAbilities(choices: MonsterChoices, signature: SignatureId): Omit<DraftAbility, 'id'>[] {
  const resistance = { kind: 'trait', slot: 'resistance', name: resistanceName(choices) } as const;
  switch (choices.rank) {
    case 'elite':
      return [starterSignature(extraSignature(choices, signature), 'extra'), resistance];
    case 'boss':
      return [resistance, ...usualLegendary(choices).slice(0, LEGENDARY_ACTIONS_LISTED).map(starterLegendary)];
    default:
      return [];
  }
}

const isRankSlot = (slot?: StarterSlot): boolean => slot === 'extra' || slot === 'resistance' || slot === 'legendary';

// leaves out starters that were already rewritten
function withoutKept<T extends Omit<DraftAbility, 'id'>>(starters: T[], kept: readonly DraftAbility[]): T[] {
  let legendaryLeft = LEGENDARY_ACTIONS_LISTED - kept.filter(ability => ability.slot === 'legendary').length;
  return starters.filter(starter =>
    starter.slot === 'legendary'
      ? !kept.some(ability => ability.legendaryId === starter.legendaryId) && legendaryLeft-- > 0
      : !kept.some(ability => ability.slot === starter.slot)
  );
}

const plainName = ({ name }: Pick<DraftAbility, 'name'>): string => name.replace(/\s*[({].*/, '').toLowerCase();
const hasNamesake = (abilities: readonly DraftAbility[], starter: Pick<DraftAbility, 'name'>): boolean =>
  abilities.some(ability => plainName(ability) === plainName(starter));

// swaps the last rank's extra abilities for this one's, except for any that were rewritten
function withRank({ abilities, choices: before, origin }: MonsterDraft, after: MonsterChoices): DraftAbility[] {
  const [oldFirst, newFirst] = [firstSignature(before), firstSignature(after)];
  const kept = abilities
    .filter(ability => ability.text || !isRankSlot(ability.slot))
    .map(ability =>
      oldFirst !== newFirst && !ability.text && ability.slot === 'signature' && ability.signatureId === oldFirst
        ? { id: ability.id, ...starterSignature(newFirst) }
        : ability
    );
  const signature = kept.find(ability => ability.slot === 'signature')?.signatureId ?? newFirst;
  // a copied monster may have legendary actions of its own
  const hasLegendary = !!origin && kept.some(ability => ability.kind === 'legendary');
  const fitting = rankAbilities(after, signature).filter(starter => !hasNamesake(kept, starter) && !(hasLegendary && starter.slot === 'legendary'));
  const added = withoutKept(fitting, kept);
  return [...kept, ...added.map((ability, i) => ({ id: nextAbilityId(abilities) + i, ...ability }))];
}

// the next one in a list that the monster doesn't have yet, or the current one if there are no others
function nextUnused<Id extends string>(ids: readonly Id[], current: Id | undefined, used: readonly (string | undefined)[]): Id | undefined {
  const at = ids.findIndex(id => id === current) + 1;
  return [...ids.slice(at), ...ids.slice(0, at)].find(id => id === current || !used.includes(id));
}

const oddFeature = (id: OddFeatureId) => ({ slot: 'odd', oddFeatureId: id, kind: ODD_FEATURES[id].kind, name: ODD_FEATURES[id].name }) as const;

const listIdOf = ({ signatureId, legendaryId, traitId, oddFeatureId }: NewAbility) => signatureId ?? legendaryId ?? traitId ?? oddFeatureId;

// a copied monster can have one of these without it coming from the list
const without = (options: NewAbility[], abilities: readonly DraftAbility[]): NewAbility[] =>
  options.filter(option => !hasNamesake(abilities, option) && !abilities.some(ability => listIdOf(ability) === listIdOf(option)));

export const newTraits = (abilities: readonly DraftAbility[]): NewAbility[] =>
  without(TRAIT_IDS.map(id => ({ ...creatureTrait(id), picked: true })), abilities);
export const newOddFeatures = (abilities: readonly DraftAbility[]): NewAbility[] => without(ODD_FEATURE_IDS.map(oddFeature), abilities);

// what could take an ability's place, itself included; empty when nothing else could
export function swapOptions(ability: DraftAbility, { choices, abilities }: MonsterDraft): NewAbility[] {
  const { slot, text } = ability;
  if (text) {
    return [];
  }
  const others = abilities.filter(other => other.id !== ability.id);
  const optionsFor = (): NewAbility[] => {
    switch (slot) {
      case 'signature':
      case 'extra':
        return without(usualSignatures(choices).map(id => starterSignature(id, slot)), others);
      case 'legendary':
        return without(usualLegendary(choices).map(starterLegendary), others);
      case 'trait':
        return newTraits(others);
      case 'odd':
        return newOddFeatures(others);
      default:
        return [];
    }
  };
  const options = optionsFor();
  const at = options.findIndex(option => listIdOf(option) === listIdOf(ability));
  const all = at < 0 ? [ability, ...options] : options.map((option, i) => (i === at ? ability : option)); // it may be renamed
  return all.length > 1 ? all : [];
}

// styles that don't cast spells don't start just because of what the creature is
export function usualSpellList(choices: MonsterChoices): SpellListId {
  const { spellList } = styleOf(choices);
  return spellList === 'none' ? spellList : defaultsFor(choices).spellList ?? spellList;
}

// the style's first choice, except that only arcane casters use Intelligence
export function usualAbility(choices: MonsterChoices): Ability {
  const [first] = styleOf(choices).mainAbilities;
  return first === 'int' && (choices.spellList === 'divine' || choices.spellList === 'primal') ? 'wis' : first;
}

// Applies new choices. A new role or style brings its own starter abilities, and keeps any that were written or borrowed.
// A copied monster already has abilities, spells and a main ability, so for those a new role or style only changes its numbers.
export function withChoices(draft: MonsterDraft, change: Partial<MonsterChoices>): MonsterDraft {
  const before = draft.choices;
  const choices = { ...before, ...broughtByKind(before, change), ...broughtByShape(before, change), ...change };
  choices.stylePicked = before.stylePicked || !!(change.role || change.style);
  if (change.natural === undefined && before.natural === !!defaultsFor(before).natural) {
    choices.natural = !!defaultsFor(choices).natural;
  }
  if (!('spellTheme' in change) && before.spellTheme === kindById(before.kind)?.spellTheme) {
    choices.spellTheme = kindById(choices.kind)?.spellTheme;
  }

  const isNewRole = choices.role !== before.role;
  if (isNewRole && choices.style === before.style) {
    choices.style = roleById(choices.role).styles[0].id;
  }
  const isNewStyle = isNewRole || choices.style !== before.style;
  // choices that were left at the old defaults move to the new ones
  if (!draft.origin && (isNewRole || before.spellList === usualSpellList(before))) {
    choices.spellList = change.spellList ?? usualSpellList(choices);
  }
  if (!draft.origin && (isNewRole || before.mainAbility === usualAbility(before))) {
    choices.mainAbility = change.mainAbility ?? usualAbility(choices);
  }

  const getsStarters = isNewStyle && !draft.origin;
  const ranked = getsStarters || rankOf(choices) === rankOf(before) ? draft.abilities : withRank(draft, choices);
  const abilities = getsStarters ? withFreshStarters(draft.abilities, choices) : withUsualAttacks(ranked, before, choices, !draft.origin);
  const isNewCreature = choices.type !== before.type || choices.kind !== before.kind || choices.shape !== before.shape;
  // single spells were picked from the old list, so only the shuffle and hand-added spells carry over
  const isNewSpellList = isNewStyle || choices.spellList !== before.spellList || choices.spellTheme !== before.spellTheme;
  const spells =
    isNewSpellList && draft.spells
      ? {
          ...(draft.spells.seed !== undefined ? { seed: draft.spells.seed } : {}),
          ...(draft.spells.added?.length ? { added: draft.spells.added } : {}),
          ...(draft.spells.onlyAdded ? { onlyAdded: true } : {})
        }
      : draft.spells;
  return {
    ...draft,
    choices,
    ...(draft.origin ? { origin: withCasting(draft.origin, before, choices) } : {}),
    spells,
    abilities: isNewCreature ? withUsualTraits(abilities, choices) : abilities
  };
}

// a copied monster casts with its own ability until another spell list or mental main ability is picked
function withCasting(origin: MonsterOrigin, before: MonsterChoices, after: MonsterChoices): MonsterOrigin {
  const isNewMain = after.mainAbility !== before.mainAbility && MENTAL.includes(after.mainAbility);
  return isNewMain || after.spellList !== before.spellList ? { ...origin, casting: undefined, spellDc: 0 } : origin;
}

function broughtByKind(before: MonsterChoices, change: Partial<MonsterChoices>): Partial<MonsterChoices> {
  const kind = change.kind === before.kind ? undefined : kindById(change.kind);
  if (!kind) {
    return {};
  }
  const picksStyle = before.stylePicked || change.role || change.style;
  return { type: kind.type, size: kind.size, ...(picksStyle ? {} : kind.usual) };
}

function broughtByShape(before: MonsterChoices, change: Partial<MonsterChoices>): Partial<MonsterChoices> {
  const shape = change.shape === before.shape ? undefined : shapeById(change.shape);
  if (!shape) {
    return {};
  }
  const picksStyle = before.stylePicked || change.role || change.style;
  const isPerson = before.type === 'humanoid' && !before.kind && !change.kind;
  return { size: shape.size, ...(isPerson ? { type: shape.type } : {}), ...(picksStyle ? {} : shape.usual) };
}

// swaps the last creature's traits for this one's, except for any that were picked or rewritten
export function withUsualTraits(abilities: DraftAbility[], choices: MonsterChoices): DraftAbility[] {
  const kept = abilities.filter(ability => ability.slot !== 'trait' || ability.picked || ability.text);
  const traits = starterTraits(choices).filter(trait => !kept.some(ability => ability.traitId === trait.traitId) && !hasNamesake(kept, trait));
  return [...kept, ...traits.map((ability, i) => ({ id: nextAbilityId(abilities) + i, ...ability }))];
}

function withFreshStarters(abilities: DraftAbility[], choices: MonsterChoices): DraftAbility[] {
  const kept = abilities.filter(ability => ability.text || ability.slot === 'trait' || ability.slot === 'odd');
  const fresh = withoutKept(starterAbilities(choices, nextAbilityId(abilities)), kept);
  return [...fresh, ...kept];
}

// Weapons, claws and spells each bring different attacks. Renamed ones keep their names, and removed ones stay gone.
function withUsualAttacks(abilities: DraftAbility[], before: MonsterChoices, after: MonsterChoices, addsMissing: boolean): DraftAbility[] {
  const [oldAttacks, newAttacks] = [usualAttacks(before), usualAttacks(after)];
  const [signatures, legendary] = [usualSignatures(after), usualLegendary(after)];
  const usedSignatures = abilities.map(ability => ability.signatureId);
  const usedLegendary = abilities.map(ability => ability.legendaryId);
  const updated = abilities.flatMap(ability => {
    const { slot, signatureId, legendaryId } = ability;
    if (ability.text) {
      return [ability];
    }
    if (signatureId && !signatures.includes(signatureId)) {
      const other = nextUnused(signatures, signatureId, usedSignatures);
      if (other) {
        usedSignatures.push(other);
        return [{ id: ability.id, ...starterSignature(other, slot === 'extra' ? 'extra' : 'signature') }];
      }
      return [];
    }
    if (legendaryId && !legendary.includes(legendaryId)) {
      const other = legendary.find(id => !usedLegendary.includes(id));
      usedLegendary.push(other);
      return other ? [{ id: ability.id, ...starterLegendary(other) }] : [];
    }
    if (slot === 'resistance') {
      return [ability.name === resistanceName(before) ? { ...ability, name: resistanceName(after) } : ability];
    }
    if (slot !== 'melee' && slot !== 'ranged') {
      return [ability];
    }
    const attack = newAttacks[slot];
    return attack ? [ability.name === oldAttacks[slot]?.name ? { ...ability, name: attack.name } : ability] : [];
  });
  const added = starterAttacks(newAttacks)
    .filter(({ slot }) => addsMissing && !oldAttacks[slot] && !updated.some(ability => ability.slot === slot))
    .map((ability, i) => ({ id: nextAbilityId(abilities) + i, ...ability }));
  const at = updated.map(({ slot }) => slot === 'multiattack' || slot === 'melee' || slot === 'ranged').lastIndexOf(true) + 1;
  return added.length ? [...updated.slice(0, at), ...added, ...updated.slice(at)] : updated;
}

function attackEntry(attack: RoleAttack, usualDamage: number, basis: NumberBasis, dcBonus: number): Entry {
  const damage = usualDamage * (attack.share ?? 1);
  const isSplit = attack.plus && damage >= MIN_SPLIT_DAMAGE;
  const amounts = isSplit
    ? `${damageText(damage / 2, attack.die, basis.mod)} ${attack.damageType} damage plus ${damageText(damage / 2, 6)} ${attack.plus} damage.`
    : `${damageText(damage, attack.die, basis.mod)} ${attack.damageType} damage.`;
  const effect = attack.effect ? ` ${attack.effect(saveDc(basis) + dcBonus)}` : '';
  return `{@atkr ${attack.codes}} {@hit ${attackBonus(basis)}}, ${attack.range} {@h}${amounts}${effect}`;
}

const joinNames = (names: string[]): string =>
  names.length > 1 ? `, using ${names.slice(0, -1).join(', ')} or ${names.at(-1)} in any combination` : '';

// how many attacks it makes on its turn
function attackCount(style: Style, rank: Rank, usual: number): number {
  return style.oneAttack || rank.oneAttack ? 1 : Math.max(usual, rank.fewestAttacks ?? 1);
}

function multiattackEntry(count: number, attackNames: string[]): Entry {
  const attacks = attackNames.length === 1 ? `${attackNames[0]} attacks` : 'attacks';
  return `The ${SELF} makes ${COUNT_WORDS[count] ?? String(count)} ${attacks}${joinNames(attackNames)}.`;
}

// an ability's text at the monster's current numbers, still holding SELF; undefined when it doesn't apply at this CR
export function abilityEntries(ability: DraftAbility, draft: MonsterDraft, stats?: MonsterStats): Entry[] | undefined {
  const { choices } = draft;
  const basis = draftBasis(draft);
  if (ability.text) {
    return rescaleEntries(ability.text.entries, ability.text.basis, basis);
  }

  const style = styleOf(choices);
  const baseline = baselineFor(choices.cr);
  const rank = rankOf(choices);
  const damage = baseline.damage * style.damage * rank.damage;
  const attacks = attackCount(style, rank, baseline.attacks);
  const usual = usualAttacks(choices);
  switch (ability.slot) {
    case 'multiattack': {
      const names = draft.abilities.filter(other => other.slot === 'melee' || other.slot === 'ranged').map(other => other.name);
      return attacks > 1 && names.length ? [multiattackEntry(attacks, names)] : undefined;
    }
    case 'melee':
    case 'ranged': {
      const attack = usual[ability.slot];
      return attack && [attackEntry(attack, damage / attacks, attack.isSpell ? castingBasis(draft, stats) : basis, style.dc)];
    }
    case 'resistance':
      return [`If the ${SELF} fails a saving throw, it can choose to succeed instead.`];
    case 'signature':
    case 'extra':
    case 'legendary':
    case 'trait':
    case 'odd':
      return templateOf(ability)?.entries({
        dc: saveDc(basis) + style.dc,
        hit: attackBonus(basis),
        damageType: (usual.melee ?? usual.ranged)?.damageType ?? 'Bludgeoning',
        rangedDamageType: (usual.ranged ?? usual.melee)?.damageType ?? 'Piercing',
        casts: castsSpells(choices),
        servant: { ac: baseline.ac - 2, hp: Math.max(1, Math.round(baseline.hp * 0.2)) },
        escapeDamage: Math.max(5, Math.round(baseline.hp * 0.03) * 5),
        regained: Math.max(1, Math.round(baseline.hp * 0.1)),
        damage: (share, sides) => damageText(damage * share, sides),
        healing: (share, sides) => damageText(damage * share, sides).replace('@damage', '@dice')
      });
    default:
      return [];
  }
}

export const fillSelf = (entries: Entry[], choices: Pick<MonsterChoices, 'name' | 'named'>): Entry[] =>
  entries.map(entry => mapEntryText(entry, text => fillName(text, choices)));

// ---------- plain editing ----------

// an ability as lines for a text box: one paragraph or list item each
export function entriesToLines(entries: Entry[]): string[] {
  return entries.flatMap(entry => {
    if (!isEntryObject(entry)) {
      return [entry];
    }
    const inner = entriesToLines([
      ...(entry.entry ? [entry.entry] : []),
      ...(entry.entries ?? []),
      ...(entry.items ?? []),
      ...(entry.rows ?? []).map(row => row.map(cell => (typeof cell === 'string' ? cell : (cell.entry ?? cell.roll?.exact ?? ''))).join(': '))
    ]);
    if (!entry.name) {
      return inner;
    }
    const heading = `{@b ${entry.name.replace(/[.:]$/, '')}.}`;
    return inner.length ? [`${heading} ${inner[0]}`, ...inner.slice(1)] : [heading];
  });
}

export const abilityText = (ability: DraftAbility, draft: MonsterDraft): string =>
  entriesToLines(fillSelf(abilityEntries(ability, draft) ?? [], draft.choices)).join('\n');

// typed text becomes the ability's own, written for the monster as it is now
export function withText(ability: DraftAbility, text: string, draft: MonsterDraft): DraftAbility {
  const { name, named } = draft.choices;
  const generic = (line: string) => (named ? properNames(name).reduce(replaceProperName, line) : replaceNoun(line, selfName(name)));
  const entries = text
    .split('\n')
    .map(line => generic(line.trim()))
    .filter(Boolean);
  return { ...ability, text: { entries, basis: draftBasis(draft) } };
}
