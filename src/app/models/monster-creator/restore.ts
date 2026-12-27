import { isBaselineCr } from './baseline';
import { rankOf } from './ranks';
import { SPELL_ATTACKS, isStyleId, styleOf } from './roles';
import { HIT_DICE } from './stats';
import { templateOf } from './templates';
import { ABILITIES, ABILITY_KINDS, AddedSpell, CREATURE_LIST_KEYS, DraftAbility, DraftSpells, MonsterDraft, MonsterOrigin, SPELL_BUCKETS } from './types';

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
    isStyleId(choices.style) &&
    choices.size in HIT_DICE &&
    (ABILITIES as readonly string[]).includes(choices.mainAbility)
  );
}

// an ability that's no longer in the lists is left out, unless its text was written
function restoreAbility(ability: DraftAbility): DraftAbility[] {
  if (
    !isRecord(ability) ||
    typeof ability.id !== 'number' ||
    typeof ability.name !== 'string' ||
    !(ABILITY_KINDS as readonly string[]).includes(ability.kind)
  ) {
    return [];
  }
  if (ability.text && (!Array.isArray(ability.text.entries) || !isBaselineCr(ability.text.basis?.cr))) {
    return [];
  }
  if (!ability.templateId || templateOf(ability)) {
    return [ability];
  }
  if (!ability.text) {
    return [];
  }
  const rest = { ...ability };
  delete rest.templateId;
  return [rest];
}

function restoreAddedSpells(value: unknown): AddedSpell[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const added = value.filter(
    entry =>
      isRecord(entry) &&
      typeof entry['name'] === 'string' &&
      entry['name'].trim().length > 0 &&
      (SPELL_BUCKETS as readonly string[]).includes(entry['label'] as string)
  );
  return added.length ? added : undefined;
}

function restoreSpells(spells: DraftSpells | undefined): DraftSpells | undefined {
  if (!spells || !isRecord(spells)) {
    return undefined;
  }
  return { ...spells, added: restoreAddedSpells(spells.added) };
}

function restoreOrigin(value: unknown): MonsterOrigin | undefined {
  if (!isOrigin(value)) {
    return undefined;
  }
  const origin: MonsterOrigin = { ...value };
  const spells = restoreAddedSpells(value.spells);
  if (spells) {
    origin.spells = spells;
  } else {
    delete origin.spells;
  }
  if (!value.spellList || !(value.spellList in SPELL_ATTACKS)) {
    delete origin.spellList;
  }
  return origin;
}

function isOrigin(value: unknown): value is MonsterOrigin {
  if (!isRecord(value) || !isRecord(value['scores']) || !isRecord(value['saves']) || !isRecord(value['skills'])) {
    return false;
  }
  const { scores } = value;
  return (
    ['hp', 'ac', 'initiative', 'spellDc'].every(key => Number.isFinite(value[key])) &&
    ABILITIES.every(ability => Number.isFinite((scores as Record<string, unknown>)[ability])) &&
    typeof value['speed'] === 'string' &&
    CREATURE_LIST_KEYS.every(key => Array.isArray(value[key]))
  );
}

// a stored monster without anything the creator no longer has, or undefined when it can't be used
export function restoreDraft(value: unknown): MonsterDraft | undefined {
  if (!isDraft(value)) {
    return undefined;
  }
  const { choices } = value;
  const spellList = choices.spellList in SPELL_ATTACKS ? choices.spellList : styleOf(choices).spellList;
  const rank = rankOf(choices).id;
  return {
    ...value,
    choices: { ...choices, rank, spellList },
    origin: restoreOrigin(value.origin),
    spells: restoreSpells(value.spells),
    abilities: value.abilities.flatMap(restoreAbility)
  };
}
