import { slugify } from './text';
import { RollCheck, RollKind, encodeRollSpec, isD20Roll, parseRoll } from 'src/app/shared/dice/dice';

// tags that become route links
export const ROUTED_TAGS: Readonly<Record<string, string>> = {
  creature: 'bestiary',
  spell: 'spells',
  item: 'items',
  feat: 'feats',
  'epic-boon': 'epic-boons',
  class: 'classes',
  background: 'backgrounds',
  ancestry: 'ancestries',
  'other-features': 'other-features',
  condition: 'conditions',
  status: 'conditions',
  disease: 'conditions',
  rule: 'rules',
  variantrule: 'rules',
  action: 'rules',
  skill: 'rules',
  sense: 'rules',
  itemMastery: 'rules',
  place: 'map',
  lore: 'lore'
};

// tags with their own formatting in renderTag
const FORMATTED_TAGS = new Set([
  'h',
  'hit',
  'actSave',
  'actSaveFail',
  'actSaveSuccess',
  'actTrigger',
  'actResponse',
  'dc',
  'recharge',
  'damage',
  'dice',
  'chance',
  'atk',
  'atkr',
  'b',
  'i'
]);

// {@atk mw,rw} codes
const ATTACK_TYPES: Readonly<Record<string, string>> = {
  m: 'Melee',
  r: 'Ranged',
  mw: 'Melee Weapon',
  rw: 'Ranged Weapon',
  ms: 'Melee Spell',
  rs: 'Ranged Spell'
};

// any tag that isn't routed or formatted renders as its label (e.g. {@language Sylvan})
export function isRenderedTag(tag: string): boolean {
  return tag in ROUTED_TAGS || FORMATTED_TAGS.has(tag);
}

export function transformLinks(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  if (!value.includes('@')) {
    return value;
  }

  return value
    .replace(/{@h}/g, '<em>Hit: </em>')
    .replace(/{@([\w-]+)(?:\s([^}]+))?}/g, (_match, tag: string, rawBody = '') =>
      renderTag(tag, rawBody.trim())
    );
}

function renderTag(tag: string, rawBody: string): string {
  let body = rawBody;
  let displayText = '';
  let queryText = '';

  // Handle pipe syntax:
  // - {@page Name|display text}
  // - {@page Name|Class|Source|Level} -> show first segment if >2 parts
  if (body.includes('|')) {
    const parts = body.split('|');
    body = parts[0];
    if (parts.length === 2) {
      displayText = parts[1];
    } else if (tag === 'filter' || tag === 'classFeature' || tag === 'subclassFeature') {
      displayText = parts[0];
    } else {
      displayText = parts[parts.length - 1] || parts[0];
    }
  }

  if (body.includes('?')) {
    const [pathPart, queryPart] = body.split('?');
    body = pathPart;
    queryText = queryPart;
  }

  const label = displayText || body;

  switch (tag) {
    case 'hit': {
      const bonus = Number(body.replace(/^\+/, ''));
      if (!Number.isFinite(bonus)) {
        return `+${label}`;
      }
      const signed = bonus < 0 ? String(bonus) : `+${bonus}`;
      return rollButton('attack', `1d20${signed}`, displayText || signed);
    }
    case 'damage':
    case 'dice':
      return rollButton(tag, body, label);
    case 'chance': {
      const percent = Number(body);
      return rollButton('chance', '1d100', displayText || `${body} percent`, Number.isFinite(percent) ? { atMost: percent } : undefined);
    }
    case 'actSave':
      return `<em>${body} Saving Throw:</em>`;
    case 'actSaveFail':
      return '<em>Failure: </em>';
    case 'actSaveSuccess':
      return '<em>Success: </em>';
    case 'actTrigger':
      return '<em>Trigger: </em>';
    case 'actResponse':
      return '<em>Response: </em>';
    case 'dc':
      return `DC ${body}`;
    case 'recharge': {
      const min = Number(body) || 6;
      return rollButton('recharge', '1d6', body ? `(Recharge ${body}–6)` : '(Recharge 6)', { atLeast: min });
    }
    case 'atk':
    case 'atkr': {
      const kinds = body.split(',').map(code => ATTACK_TYPES[code.trim()] ?? code.trim());
      return `<em>${kinds.join(' or ')} Attack:</em>`;
    }
    case 'b':
      return `<strong>${label}</strong>`;
    case 'i':
      return `<em>${label}</em>`;
  }

  const routeRoot = ROUTED_TAGS[tag];
  if (!routeRoot) {
    return label;
  }
  const slug = slugify(body);
  const basePath = slug ? `/${routeRoot}/${slug}` : `/${routeRoot}`;
  const routePath = queryText ? `${basePath}?${queryText}` : basePath;

  return `<a class="internal-link" href=".${routePath}">${label}</a>`;
}

const ROLL_HINTS: Readonly<Record<RollKind, string>> = {
  attack: 'Shift: advantage, Alt: disadvantage',
  damage: 'Shift: critical hit',
  dice: '',
  recharge: '',
  chance: ''
};

// An inline roll the dice tray picks up; plain text if the formula can't be rolled.
// Only markup Angular's sanitizer keeps: a span acting as a button, with the kind in its
// class and the roll in its value attribute (see encodeRollSpec).
function rollButton(kind: RollKind, formula: string, label: string, check?: RollCheck): string {
  const parsed = parseRoll(formula);
  if (!parsed) {
    return label;
  }
  // a plain {@dice d20} gets advantage too
  const hint = kind === 'dice' && isD20Roll(parsed) ? ROLL_HINTS.attack : ROLL_HINTS[kind];
  const title = `Roll ${formula}${hint ? ` (${hint})` : ''}`;
  const value = encodeRollSpec(formula, check);
  return `<span class="dice-roll dice-roll-${kind}" role="button" tabindex="0" title="${escapeAttr(title)}" value="${escapeAttr(value)}">${label}</span>`;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
