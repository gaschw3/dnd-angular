import { isBaselineCr } from './baseline';
import { ROLES, SPELL_ATTACKS, styleOf } from './roles';
import { HIT_DICE, templateOf } from './stats';
import { ABILITIES, DraftAbility, DraftSpells, MonsterDraft, MonsterOrigin, SPELL_BUCKETS } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function isDraft(value: unknown): value is MonsterDraft {
  if (!isRecord(value) || !isRecord(value['edits']) || !Array.isArray(value['abilities']) || !isRecord(value['choices'])) {
    return false;
  }
  const choices = value['choices'] as unknown as MonsterDraft['choices'];
  return (
    typeof choices.name === 'string' &&
    typeof choices.alignment === 'string' &&
    isBaselineCr(choices.cr) &&
    ROLES.some(role => role.id === choices.role && role.styles.some(style => style.id === choices.style)) &&
    choices.size in HIT_DICE &&
    (ABILITIES as readonly string[]).includes(choices.mainAbility)
  );
}

// an ability that's no longer in the lists is left out, unless its text was written
function restoreAbility(ability: DraftAbility): DraftAbility[] {
  if (!isRecord(ability) || typeof ability.name !== 'string') {
    return [];
  }
  if (ability.text && (!Array.isArray(ability.text.entries) || !isBaselineCr(ability.text.basis?.cr))) {
    return [];
  }
  const { signatureId, legendaryId, traitId, oddFeatureId, ...others } = ability;
  if (!(signatureId ?? legendaryId ?? traitId ?? oddFeatureId) || templateOf(ability)) {
    return [ability];
  }
  return ability.text ? [others] : [];
}

function restoreSpells(spells: DraftSpells | undefined): DraftSpells | undefined {
  if (!spells || !isRecord(spells)) {
    return undefined;
  }
  const added = Array.isArray(spells.added)
    ? spells.added.filter(
        entry =>
          isRecord(entry) &&
          typeof entry['name'] === 'string' &&
          entry['name'].trim().length > 0 &&
          (SPELL_BUCKETS as readonly string[]).includes(entry['label'] as string)
      )
    : undefined;
  return { ...spells, added: added?.length ? added : undefined };
}

const ORIGIN_LISTS = ['senses', 'languages', 'resist', 'immune', 'vulnerable', 'conditionImmune'] as const;

function isOrigin(value: unknown): value is MonsterOrigin {
  if (!isRecord(value) || !isRecord(value['scores']) || !isRecord(value['saves']) || !isRecord(value['skills'])) {
    return false;
  }
  const { scores } = value;
  return (
    ['hp', 'ac', 'initiative', 'spellDc'].every(key => Number.isFinite(value[key])) &&
    ABILITIES.every(ability => Number.isFinite((scores as Record<string, unknown>)[ability])) &&
    typeof value['speed'] === 'string' &&
    ORIGIN_LISTS.every(key => Array.isArray(value[key]))
  );
}

// a stored monster without anything the creator no longer has, or undefined when it can't be used
export function restoreDraft(value: unknown): MonsterDraft | undefined {
  if (!isDraft(value)) {
    return undefined;
  }
  const { choices } = value;
  const spellList = choices.spellList in SPELL_ATTACKS ? choices.spellList : styleOf(choices).spellList;
  return {
    ...value,
    choices: { ...choices, spellList },
    origin: isOrigin(value.origin) ? value.origin : undefined,
    spells: restoreSpells(value.spells),
    abilities: value.abilities.flatMap(restoreAbility)
  };
}
