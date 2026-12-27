import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { CasterList, SPELLS, SpellUse } from './spell-lists';
import { SPELL_THEMES, spellThemeById } from './spell-themes';
import { DraftSpells, MonsterOrigin, SPELL_BUCKETS, SpellBucket } from './types';

// the highest CR that tops out at each spell level, from level 1
const SPELL_LEVEL_CRS = [0.5, 2, 4, 7, 10, 12, 14, 16];

function highestSpellLevel(cr: string, fullCaster = true): number {
  const index = SPELL_LEVEL_CRS.findIndex(limit => getSortCr(cr) <= limit);
  const level = index < 0 ? 9 : index + 1;
  return fullCaster ? level : Math.ceil(level / 2);
}

// what decides a monster's spells
export interface SpellPlan {
  use: SpellUse;
  list: CasterList;
  cr: string;
  fullCaster: boolean;
  theme?: string;
  spells?: DraftSpells;
}

export interface SpellPick {
  name: string;
  level: number; // -1 for hand-added spells
  label?: SpellBucket;
  note?: string;
  canSwap?: boolean;
}

interface SpellRow {
  label: string;
  spells: SpellPick[];
}

// healers keep a healing spell and summoners something to summon, whatever the theme or shuffle
const MAINSTAYS: Partial<Record<SpellUse, RegExp>> = {
  support: /Heal|Cure Wounds|^Aid$|Aura of (Life|Vitality)/,
  summon: /^(Summon|Conjure|Giant Insect|Gate)/
};
// spells that are nearly the same, so a list doesn't show both
const TWINS: readonly (readonly [string, string])[] = [
  ['Memento Mori', 'Chill Touch'],
  ['Scintillating Bolt', 'Prismatic Bolt']
];
const FEWEST_SHOWN = 2; // the highest level only shows this many
// how likely shuffled spells are to be picked, next to the first one in an unthemed list
const LAST_WEIGHT = 0.35; // the first spells are the most iconic, so the odds fall toward the end of a list
const THEMED_WEIGHT = 3;
const OTHER_THEME_WEIGHT = 0.4; // a fire mage can still have Ice Knife, but not often
const ENOUGH_THEMED = 3; // with fewer than this at a level, always having one would mean always having the same one

// a uniform [0, 1) number that looks random, but is the same each time for the same seed and name
function scramble(seed: number, name: string): number {
  let hash = seed | 0;
  for (const letter of name) {
    hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
    hash ^= hash >>> 15;
  }
  return (hash >>> 0) / 2 ** 32;
}

// divine and primal casters can take a theme from each other, so a storm cleric gets Call Lightning
const NEIGHBORS: Partial<Record<CasterList, CasterList>> = { divine: 'primal', primal: 'divine' };

// themed spells from other styles, except for the fighting styles, which only cast what suits a melee
function themedElsewhere({ use, list }: SpellPlan, level: number, themed: ReadonlySet<string>): string[] {
  if (use === 'close' || use === 'mobile') {
    return [];
  }
  const neighbor = NEIGHBORS[list];
  const lists = neighbor ? [list, neighbor] : [list];
  const pools = lists.flatMap(from => (['ranged', 'control', 'support', 'summon'] as const).flatMap(other => SPELLS[other][from][level]));
  return pools.filter(name => themed.has(name));
}

// whichever twin comes second goes to the back of the line
function partTwins(names: string[]): string[] {
  const second = new Set(
    TWINS.filter(pair => pair.every(name => names.includes(name))).map(([a, b]) => (names.indexOf(a) < names.indexOf(b) ? b : a))
  );
  return [...names.filter(name => !second.has(name)), ...names.filter(name => second.has(name))];
}

const OTHER_THEMES: ReadonlySet<string> = new Set(SPELL_THEMES.flatMap(theme => theme.spells));

// a random order where heavier spells tend to come first
function shuffledOrder(pool: string[], themed: ReadonlySet<string>, seed: number): string[] {
  const weightOf = (name: string, place: number): number => {
    if (themed.has(name)) {
      return THEMED_WEIGHT;
    }
    const weight = 1 - (1 - LAST_WEIGHT) * place;
    return themed.size && OTHER_THEMES.has(name) ? weight * OTHER_THEME_WEIGHT : weight;
  };
  return pool
    .map((name, i) => ({ name, key: -Math.log(1 - scramble(seed, name)) / weightOf(name, i / pool.length) }))
    .sort((a, b) => a.key - b.key)
    .map(({ name }) => name);
}

const withFirst = (names: string[], isFirst: (name: string) => boolean): string[] => {
  const found = names.findIndex(isFirst);
  return found < 0 ? names : [names[found], ...names.filter((_, i) => i !== found)];
};

// every spell that could be picked at a level, in the order they'd be used
function spellOrder(plan: SpellPlan, level: number): string[] {
  const { use, list, spells, theme } = plan;
  const typed = spells?.levels?.[level]?.order;
  if (typed) {
    return typed;
  }
  const pool = SPELLS[use][list][level];
  const themeDef = spellThemeById(theme);
  const exclusive = use === 'close' || use === 'mobile' ? [] : (themeDef?.onlyThemed?.[level] ?? []);
  const themed = new Set([...(themeDef?.spells ?? []), ...exclusive]);
  const all = [
    ...new Set([...pool.filter(name => themed.has(name)), ...exclusive, ...themedElsewhere(plan, level, themed), ...pool])
  ];
  const seed = spells?.seed;
  let order = partTwins(seed === undefined ? all : shuffledOrder(all, themed, seed));
  if (seed !== undefined && all.filter(name => themed.has(name)).length >= ENOUGH_THEMED) {
    order = withFirst(order, name => themed.has(name));
  }
  const mainstay = MAINSTAYS[use];
  const hasMainstay = !mainstay || order.slice(0, FEWEST_SHOWN).some(name => mainstay.test(name));
  return hasMainstay ? order : withFirst(order, name => mainstay.test(name));
}

const removedAt = (spells: DraftSpells | undefined, level: number): number => spells?.levels?.[level]?.removed ?? 0;

// styles that mostly fight get weaker spells and fewer of them
export function spellRows(plan: SpellPlan): SpellRow[] {
  const { cr, fullCaster, spells } = plan;
  const top = highestSpellLevel(cr, fullCaster);
  const pick = (level: number, count: number): SpellPick[] => {
    const order = spellOrder(plan, level);
    const shown = Math.max(0, count - removedAt(spells, level));
    const canSwap = order.length > shown;
    return order.slice(0, shown).map(name => ({ name, level, canSwap }));
  };
  const lower = (count: number) => (top > 1 ? pick(top - 1, count) : []);
  const generated = new Map<SpellBucket, SpellPick[]>(
    spells?.onlyAdded
      ? []
      : fullCaster
        ? [
            ['At will', pick(0, 3)],
            ['2/day each', lower(3)],
            ['1/day each', pick(top, 2)]
          ]
        : [
            ['At will', pick(0, 2)],
            ['1/day each', [...lower(1), ...pick(top, 2)]]
          ]
  );
  const seen = new Set([...generated.values()].flat().map(spell => spell.name.toLowerCase()));
  const extra = new Map<SpellBucket, SpellPick[]>();
  for (const added of spells?.added ?? []) {
    const key = added.name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const list = extra.get(added.label) ?? [];
    list.push({ name: added.name, level: -1, label: added.label, note: added.note, canSwap: false });
    extra.set(added.label, list);
  }
  return SPELL_BUCKETS.map(label => ({
    label,
    spells: [...(generated.get(label) ?? []), ...(extra.get(label) ?? [])]
  })).filter(row => row.spells.length);
}

const shownAt = (plan: SpellPlan, level: number): number =>
  spellRows(plan).flatMap(row => row.spells).filter(spell => spell.level === level).length;

// a few more spells that suit the monster, strongest first
export function suggestedSpells(plan: SpellPlan, count: number): string[] {
  const has = new Set(spellRows(plan).flatMap(row => row.spells.map(spell => spell.name.toLowerCase())));
  const levels = Array.from({ length: highestSpellLevel(plan.cr, plan.fullCaster) + 1 }, (_, level) => level).reverse();
  const each = Math.max(2, Math.ceil(count / levels.length));
  return levels.flatMap(level => spellOrder(plan, level).filter(name => !has.has(name.toLowerCase())).slice(0, each)).slice(0, count);
}

const withLevel = (plan: SpellPlan, level: number, order: string[], removed: number): DraftSpells => ({
  ...plan.spells,
  levels: { ...plan.spells?.levels, [level]: { order, removed } }
});

// puts the next unused spell of the same level in its place, and the old one at the back of the line
export function swapSpell(plan: SpellPlan, { name, level }: SpellPick): DraftSpells {
  if (level < 0) {
    return plan.spells ?? {};
  }
  const order = spellOrder(plan, level);
  const next = order[shownAt(plan, level)];
  if (!next) {
    return plan.spells ?? {};
  }
  const swapped = order.filter(other => other !== next).map(other => (other === name ? next : other));
  return withLevel(plan, level, [...swapped, name], removedAt(plan.spells, level));
}

export function addSpell(spells: DraftSpells | undefined, name: string, label: SpellBucket): DraftSpells {
  const trimmed = name.trim();
  if (!trimmed) {
    return spells ?? {};
  }
  const without = (spells?.added ?? []).filter(entry => entry.name.toLowerCase() !== trimmed.toLowerCase());
  return { ...spells, added: [...without, { name: trimmed, label }] };
}

export function removeSpell(plan: SpellPlan, { name, level }: SpellPick): DraftSpells {
  if (level < 0) {
    const added = (plan.spells?.added ?? []).filter(entry => entry.name.toLowerCase() !== name.toLowerCase());
    return { ...plan.spells, added: added.length ? added : undefined };
  }
  const order = spellOrder(plan, level).filter(other => other !== name);
  return withLevel(plan, level, [...order, name], removedAt(plan.spells, level) + 1);
}

// a copied monster's original spell list, before any overrides
export const originSpells = (origin?: Pick<MonsterOrigin, 'spells'>): DraftSpells | undefined =>
  origin?.spells?.length ? { added: origin.spells, onlyAdded: true } : undefined;

// new spells, but no more of them than before; hand-added spells stay put unless overriding a copied monster's list
export function shuffleSpells(spells: DraftSpells | undefined, seed = Math.floor(Math.random() * 2 ** 31)): DraftSpells {
  if (spells?.onlyAdded) {
    return { seed };
  }
  const levels = Object.entries(spells?.levels ?? {}).filter(([, { removed }]) => removed);
  return {
    seed,
    levels: Object.fromEntries(levels.map(([level, { removed }]) => [level, { removed }])),
    ...(spells?.added?.length ? { added: spells.added } : {})
  };
}
