import { defaultsFor, kindById } from './kinds';
import { LEGENDARY_ACTIONS_LISTED } from './legendary';
import { rankOf } from './ranks';
import { roleOf, styleOf } from './roles';
import { shapeById } from './shapes';
import { SignatureId } from './signatures';
import {
  firstSignature,
  hasNamesake,
  nextAbilityId,
  rankAbilities,
  resistanceName,
  starterAbilities,
  starterAttacks,
  starterTraits,
  usualAttacks,
  usualLegendary,
  usualSignatures
} from './starters';
import { MENTAL } from './stats';
import { fromTemplate } from './templates';
import { Ability, DraftAbility, MonsterChoices, MonsterDraft, MonsterOrigin, NewAbility, SpellListId, StarterSlot, TemplateId } from './types';

type UsualKey = 'natural' | 'spellTheme' | 'spellList' | 'mainAbility';
type UnfilledChoices = Omit<MonsterChoices, UsualKey> & Partial<Pick<MonsterChoices, UsualKey>>;

// styles that don't cast spells don't start just because of what the creature is
function usualSpellList(choices: UnfilledChoices): SpellListId {
  const { spellList } = styleOf(choices);
  return spellList === 'none' ? spellList : defaultsFor(choices).spellList ?? spellList;
}

// the style's first choice, except that only arcane casters use Intelligence
function usualAbility(choices: UnfilledChoices): Ability {
  const [first] = styleOf(choices).mainAbilities;
  return first === 'int' && (choices.spellList === 'divine' || choices.spellList === 'primal') ? 'wis' : first;
}

// choices that follow the style and creature until they're picked; the main ability depends on the spell list, so it comes last
const USUAL_CHOICES: { readonly [Key in UsualKey]: (choices: UnfilledChoices) => MonsterChoices[Key] } = {
  natural: choices => !!defaultsFor(choices).natural,
  spellTheme: ({ kind }) => kindById(kind)?.spellTheme,
  spellList: usualSpellList,
  mainAbility: usualAbility
};
const USUAL_KEYS = Object.keys(USUAL_CHOICES) as UsualKey[];

// sets these choices to the usual ones, or just any that are missing
export const withUsualChoices = (choices: UnfilledChoices, keys = USUAL_KEYS.filter(key => choices[key] === undefined)): MonsterChoices =>
  keys.reduce((filled, key) => ({ ...filled, [key]: USUAL_CHOICES[key](filled) }), choices) as MonsterChoices;

// Applies new choices. A new role or style brings its own starter abilities, and keeps any that were written or borrowed.
// A copied monster already has abilities, spells and a main ability, so for those a new role or style only changes its numbers.
export function withChoices(draft: MonsterDraft, change: Partial<MonsterChoices>, random: () => number = () => 0): MonsterDraft {
  const before = draft.choices;
  const picked = { ...change, ...(change.style ? { stylePicked: true } : {}) };
  const changed: MonsterChoices = { ...before, ...broughtByCreature(before, picked), ...picked };
  const isNewStyle = changed.style !== before.style;
  const isNewRole = roleOf(changed).id !== roleOf(before).id;
  // choices that were left at the old defaults move to the new ones
  const isLeftToUsual = (key: UsualKey): boolean => {
    if (key in change) {
      return false;
    }
    const isUnchanged = before[key] === USUAL_CHOICES[key](before);
    return key === 'spellList' || key === 'mainAbility' ? !draft.origin && (isNewRole || isUnchanged) : isUnchanged;
  };
  const choices = withUsualChoices(changed, USUAL_KEYS.filter(isLeftToUsual));

  const getsStarters = isNewStyle && !draft.origin;
  const ranked = getsStarters || rankOf(choices) === rankOf(before) ? draft.abilities : withRank(draft, choices, random);
  const abilities = getsStarters ? withFreshStarters(draft.abilities, choices, random) : withUsualAttacks(ranked, before, choices, !draft.origin);
  const isNewCreature = choices.type !== before.type || choices.kind !== before.kind || choices.shape !== before.shape;
  // single spells were picked from the old list, so only the shuffle and hand-added spells carry over;
  // picking a theme or another spell list on a copied caster overrides its original spells with generated ones
  const isNewSpellList = isNewStyle || choices.spellList !== before.spellList || choices.spellTheme !== before.spellTheme;
  const isOverridingSpells =
    !!draft.spells?.onlyAdded &&
    (choices.spellTheme !== before.spellTheme ||
      (choices.spellList !== before.spellList && choices.spellList !== 'none' && choices.spellList !== draft.origin?.spellList));
  const spells = isOverridingSpells
    ? undefined
    : isNewSpellList && draft.spells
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

// what a new kind or shape sets, with the shape going last
function broughtByCreature(before: MonsterChoices, change: Partial<MonsterChoices>): Partial<MonsterChoices> {
  const kind = change.kind === before.kind ? undefined : kindById(change.kind);
  const shape = change.shape === before.shape ? undefined : shapeById(change.shape);
  const isPerson = before.type === 'humanoid' && !before.kind && !change.kind;
  const style = before.stylePicked || change.stylePicked ? undefined : (shape?.usual ?? kind?.usual);
  return {
    ...(kind ? { type: kind.type, size: kind.size } : {}),
    ...(shape ? { size: shape.size, ...(isPerson ? { type: shape.type } : {}) } : {}),
    ...(style ? { style } : {})
  };
}

// swaps the last creature's traits for this one's, except for any that were picked or rewritten
export function withUsualTraits(abilities: DraftAbility[], choices: MonsterChoices): DraftAbility[] {
  const kept = abilities.filter(ability => ability.slot !== 'trait' || ability.picked || ability.text);
  const traits = starterTraits(choices).filter(trait => !kept.some(ability => ability.templateId === trait.templateId) && !hasNamesake(kept, trait));
  return [...kept, ...traits.map((ability, i) => ({ id: nextAbilityId(abilities) + i, ...ability }))];
}

function withFreshStarters(abilities: DraftAbility[], choices: MonsterChoices, random: () => number = () => 0): DraftAbility[] {
  const kept = abilities.filter(ability => ability.text || ability.picked || ability.slot === 'trait' || ability.slot === 'odd');
  const fresh = withoutKept(starterAbilities(choices, nextAbilityId(abilities), random), kept);
  return [...fresh, ...kept];
}

const isSignatureSlot = (slot?: StarterSlot): slot is 'signature' | 'extra' => slot === 'signature' || slot === 'extra';
const isRankSlot = (slot?: StarterSlot): boolean => slot === 'extra' || slot === 'resistance' || slot === 'legendary';

// leaves out starters that were already rewritten or hand-picked with the same template
function withoutKept<T extends NewAbility>(starters: T[], kept: readonly DraftAbility[]): T[] {
  let legendaryLeft = LEGENDARY_ACTIONS_LISTED - kept.filter(ability => ability.slot === 'legendary').length;
  return starters.filter(starter => {
    if (starter.slot === 'legendary') {
      return !kept.some(ability => ability.slot === 'legendary' && ability.templateId === starter.templateId) && legendaryLeft-- > 0;
    }
    if (starter.templateId && (kept.some(ability => ability.templateId === starter.templateId) || hasNamesake(kept, starter))) {
      return false;
    }
    return !kept.some(ability => !ability.picked && ability.slot === starter.slot);
  });
}

// swaps the last rank's extra abilities for this one's, except for any that were rewritten or picked
function withRank({ abilities, choices: before, origin }: MonsterDraft, after: MonsterChoices, random: () => number = () => 0): DraftAbility[] {
  const [oldFirst, newFirst] = [firstSignature(before), firstSignature(after)];
  const kept = abilities
    .filter(ability => ability.text || ability.picked || !isRankSlot(ability.slot))
    .map(ability =>
      oldFirst !== newFirst && !ability.text && !ability.picked && ability.slot === 'signature' && ability.templateId === oldFirst
        ? { id: ability.id, ...fromTemplate('signature', newFirst) }
        : ability
    );
  const signature = (kept.find(ability => ability.slot === 'signature')?.templateId as SignatureId | undefined) ?? newFirst;
  // a copied monster may have legendary actions of its own
  const hasLegendary = !!origin && kept.some(ability => ability.kind === 'legendary');
  const fitting = rankAbilities(after, signature, random).filter(starter => !hasNamesake(kept, starter) && !(hasLegendary && starter.slot === 'legendary'));
  const added = withoutKept(fitting, kept);
  return [...kept, ...added.map((ability, i) => ({ id: nextAbilityId(abilities) + i, ...ability }))];
}

// the next one in a list that the monster doesn't have yet, or the current one if there are no others
function nextUnused(ids: readonly TemplateId[], current: TemplateId, used: readonly (TemplateId | undefined)[]): TemplateId | undefined {
  const at = ids.findIndex(id => id === current) + 1;
  return [...ids.slice(at), ...ids.slice(0, at)].find(id => id === current || !used.includes(id));
}

// Weapons, claws and spells each bring different attacks. Renamed ones keep their names, and removed ones stay gone.
function withUsualAttacks(abilities: DraftAbility[], before: MonsterChoices, after: MonsterChoices, addsMissing: boolean): DraftAbility[] {
  const [oldAttacks, newAttacks] = [usualAttacks(before), usualAttacks(after)];
  const [signatures, legendary]: (readonly TemplateId[])[] = [usualSignatures(after), usualLegendary(after)];
  const usedSignatures = abilities.filter(ability => isSignatureSlot(ability.slot)).map(ability => ability.templateId);
  const usedLegendary = abilities.filter(ability => ability.slot === 'legendary').map(ability => ability.templateId);
  const updated = abilities.flatMap(ability => {
    const { slot, templateId } = ability;
    if (ability.text || ability.picked) {
      return [ability];
    }
    if (isSignatureSlot(slot) && templateId && !signatures.includes(templateId)) {
      const other = nextUnused(signatures, templateId, usedSignatures);
      if (other) {
        usedSignatures.push(other);
        return [{ id: ability.id, ...fromTemplate(slot, other) }];
      }
      return [];
    }
    if (slot === 'legendary' && templateId && !legendary.includes(templateId)) {
      const other = legendary.find(id => !usedLegendary.includes(id));
      usedLegendary.push(other);
      return other ? [{ id: ability.id, ...fromTemplate('legendary', other) }] : [];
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
