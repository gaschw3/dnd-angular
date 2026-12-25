/**
 * Resolves 5etools "_copy" entries: a monster (or its lore) written as a set of edits to another entry.
 */

// the parts of a stat block that a "*" edit reaches
const ENTRY_PROPS = ['trait', 'spellcasting', 'action', 'bonus', 'reaction', 'legendary', 'mythic', 'variant'];
const TEXT_PROPS = ['entries', 'headerEntries', 'footerEntries'];

const SKILL_ABILITIES = {
  athletics: 'str',
  acrobatics: 'dex', 'sleight of hand': 'dex', stealth: 'dex',
  arcana: 'int', history: 'int', investigation: 'int', nature: 'int', religion: 'int',
  'animal handling': 'wis', insight: 'wis', medicine: 'wis', perception: 'wis', survival: 'wis',
  deception: 'cha', intimidation: 'cha', performance: 'cha', persuasion: 'cha'
};

const toArray = value => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

export const entryKey = entry => `${entry.name}|${entry.source}`.toLowerCase();

export function abilityModifier(score) {
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(cr) {
  const value = String(cr?.cr ?? cr ?? '0');
  const rating = value.includes('/') ? 0 : Number(value) || 0;
  return Math.max(2, Math.ceil(rating / 4) + 1);
}

// `byKey` holds every entry that can be copied from, `templates` the racial templates a copy can ask for
export function resolveCopy(entry, byKey, templates = new Map(), trail = []) {
  if (!entry._copy) {
    return structuredClone(entry);
  }
  const key = entryKey(entry);
  const base = byKey.get(entryKey(entry._copy));
  if (!base || trail.includes(key)) {
    throw new Error(`"${entry.name}" (${entry.source}) copies a missing entry: ${entry._copy.name} (${entry._copy.source})`);
  }

  const { _copy: copy, ...own } = structuredClone(entry);
  const inherited = resolveCopy(base, byKey, templates, [...trail, key]);
  // these describe the base's own printing, not the copy
  for (const prop of ['_versions', 'page', 'reprintedAs', 'otherSources', 'images']) {
    delete inherited[prop];
  }

  const applied = toArray(copy._templates).map(ref => {
    const template = templates.get(entryKey(ref));
    if (!template) {
      throw new Error(`"${entry.name}" uses a missing template: ${ref.name} (${ref.source})`);
    }
    return structuredClone(template.apply);
  });
  const result = Object.assign(inherited, ...applied.map(template => template._root ?? {}), own);
  for (const prop of Object.keys(result)) {
    if (result[prop] === null) {
      delete result[prop];
    }
  }

  for (const mods of [...applied.map(template => template._mod), copy._mod]) {
    for (const [prop, edits] of Object.entries(mods ?? {})) {
      for (const edit of toArray(edits)) {
        applyEdit(result, prop, edit);
      }
    }
  }
  return result;
}

function applyEdit(target, prop, edit) {
  if (edit === 'remove') {
    delete target[prop];
    return;
  }
  const names = toArray(edit.names);
  const items = toArray(edit.items);
  const list = target[prop] ?? [];

  switch (edit.mode) {
    case 'replaceTxt': {
      const pattern = new RegExp(edit.replace, `g${edit.flags ?? ''}`);
      for (const block of (prop === '*' ? ENTRY_PROPS : [prop]).flatMap(name => target[name] ?? [])) {
        for (const text of TEXT_PROPS.filter(name => block[name])) {
          block[text] = mapStrings(block[text], value => value.replace(pattern, edit.with));
        }
      }
      return;
    }
    case 'appendArr':
      target[prop] = [...list, ...items];
      return;
    case 'prependArr':
      target[prop] = [...items, ...list];
      return;
    case 'appendIfNotExistsArr':
      target[prop] = [...list, ...items.filter(item => !list.includes(item))];
      return;
    case 'removeArr':
      requireNames(target, prop, list, names);
      target[prop] = list.filter(item => !names.includes(item.name));
      return;
    case 'replaceArr':
      requireNames(target, prop, list, [edit.replace]);
      target[prop] = list.flatMap(item => (item.name === edit.replace ? items : [item]));
      return;
    case 'setProp':
      target[prop] = edit.value;
      return;
    case 'addSkills': {
      const bonus = proficiencyBonus(target.cr);
      target.skill ??= {};
      for (const [skill, times] of Object.entries(edit.skills)) {
        const total = abilityModifier(target[SKILL_ABILITIES[skill]]) + bonus * times;
        target.skill[skill] = total < 0 ? String(total) : `+${total}`;
      }
      return;
    }
    case 'addSenses':
      for (const { type, range } of toArray(edit.senses)) {
        if (!(target.senses ?? []).some(sense => sense.toLowerCase().startsWith(type))) {
          target.senses = [...(target.senses ?? []), `${type} ${range} ft.`];
        }
      }
      return;
    default:
      throw new Error(`Unhandled edit "${edit.mode}" on ${prop} of "${target.name}"`);
  }
}

function requireNames(target, prop, list, names) {
  for (const name of names) {
    if (!list.some(item => item.name === name)) {
      throw new Error(`"${target.name}" edits a ${prop} its base doesn't have: ${name}`);
    }
  }
}

// every string in a nested value, except the object keys and "type" values
export function mapStrings(value, change) {
  if (typeof value === 'string') {
    return change(value);
  }
  if (Array.isArray(value)) {
    return value.map(item => mapStrings(item, change));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, key === 'type' ? item : mapStrings(item, change)])
    );
  }
  return value;
}
