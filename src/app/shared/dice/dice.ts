// Parses and rolls the dice formulas used by {@dice}, {@damage} and {@hit} tags,
// e.g. '2d6', '1d20+5', '1d10 + 4 + summonSpellLevel' or '1d4 × 10'.

const MAX_DICE = 100;
const MAX_SIDES = 1000;

// what a roll is for; the dice tray words the result to match
export const ROLL_KINDS = ['attack', 'damage', 'dice', 'recharge', 'chance'] as const;
export type RollKind = (typeof ROLL_KINDS)[number];

export interface DiceTerm {
  count: number;
  sides: number;
  sign: 1 | -1;
}

export interface ParsedRoll {
  dice: DiceTerm[];
  modifier: number;
  multiplier: number; // from a trailing '× 10'
  unrolled: string[]; // terms that aren't numbers, e.g. '+ summonSpellLevel'
}

// advantage/disadvantage apply to a single d20; critical doubles the dice
export type RollMode = 'normal' | 'advantage' | 'disadvantage' | 'critical';

// a recharge or percent-chance roll succeeds when the total lands in this range
export interface RollCheck {
  atLeast?: number;
  atMost?: number;
}

export interface DieResult {
  sides: number;
  value: number;
  sign: 1 | -1;
  dropped: boolean; // the discarded die of an advantage/disadvantage pair
}

export interface RollResult {
  formula: string;
  mode: RollMode;
  dice: DieResult[];
  modifier: number;
  multiplier: number;
  unrolled: string[];
  total: number;
  natural?: 1 | 20; // a single d20 that came up 1 or 20
  success?: boolean; // only set when a check was given
}

// Roll spans carry their roll in the value attribute, since Angular's HTML sanitizer drops data-* attributes:
// '2d6', '1d6|>=5' (recharge) or '1d100|<=25' (percent chance).
export function encodeRollSpec(formula: string, check?: RollCheck): string {
  if (check?.atLeast !== undefined) {
    return `${formula}|>=${check.atLeast}`;
  }
  if (check?.atMost !== undefined) {
    return `${formula}|<=${check.atMost}`;
  }
  return formula;
}

export function decodeRollSpec(spec: string): { formula: string; check?: RollCheck } {
  const [formula, condition = ''] = spec.split('|');
  const match = /^(>=|<=)(-?\d+)$/.exec(condition.trim());
  if (!match) {
    return { formula: formula.trim() };
  }
  const limit = Number(match[2]);
  return { formula: formula.trim(), check: match[1] === '>=' ? { atLeast: limit } : { atMost: limit } };
}

export function parseRoll(formula: string): ParsedRoll | null {
  let text = formula.trim();
  let multiplier = 1;

  const times = /\s*[×x*]\s*(\d+)\s*$/i.exec(text);
  if (times) {
    multiplier = Number(times[1]);
    text = text.slice(0, times.index);
  }

  const terms = text.replace(/\s+/g, '').match(/[+-]?[^+-]+/g) ?? [];
  const dice: DiceTerm[] = [];
  const unrolled: string[] = [];
  let modifier = 0;

  for (const term of terms) {
    const sign: 1 | -1 = term.startsWith('-') ? -1 : 1;
    const body = term.replace(/^[+-]/, '');
    const die = /^(\d*)d(\d+)$/i.exec(body);
    if (die) {
      const count = die[1] ? Number(die[1]) : 1;
      const sides = Number(die[2]);
      if (count < 1 || count > MAX_DICE || sides < 1 || sides > MAX_SIDES) {
        return null;
      }
      dice.push({ count, sides, sign });
    } else if (/^\d+$/.test(body)) {
      modifier += sign * Number(body);
    } else {
      unrolled.push(`${sign < 0 ? '−' : '+'} ${body}`);
    }
  }

  return dice.length ? { dice, modifier, multiplier, unrolled } : null;
}

// a lone d20 (plus any modifier): the only kind of roll advantage applies to
export function isD20Roll(parsed: ParsedRoll): boolean {
  return parsed.dice.length === 1 && parsed.dice[0].count === 1 && parsed.dice[0].sides === 20 && parsed.dice[0].sign === 1;
}

export function rollDice(
  formula: string,
  mode: RollMode = 'normal',
  check?: RollCheck,
  random: () => number = Math.random
): RollResult | null {
  const parsed = parseRoll(formula);
  if (!parsed) {
    return null;
  }

  const rollOne = (sides: number) => Math.floor(random() * sides) + 1;
  const d20 = isD20Roll(parsed);
  const effectiveMode: RollMode =
    (mode === 'advantage' || mode === 'disadvantage') && !d20 ? 'normal' : mode;

  const dice: DieResult[] = [];
  if (d20 && (effectiveMode === 'advantage' || effectiveMode === 'disadvantage')) {
    const [first, second] = [rollOne(20), rollOne(20)];
    const keepFirst = effectiveMode === 'advantage' ? first >= second : first <= second;
    dice.push({ sides: 20, value: first, sign: 1, dropped: !keepFirst });
    dice.push({ sides: 20, value: second, sign: 1, dropped: keepFirst });
  } else {
    for (const term of parsed.dice) {
      const count = effectiveMode === 'critical' ? term.count * 2 : term.count;
      for (let i = 0; i < count; i++) {
        dice.push({ sides: term.sides, value: rollOne(term.sides), sign: term.sign, dropped: false });
      }
    }
  }

  const kept = dice.filter(die => !die.dropped);
  const total = (kept.reduce((sum, die) => sum + die.sign * die.value, 0) + parsed.modifier) * parsed.multiplier;

  const result: RollResult = {
    formula,
    mode: effectiveMode,
    dice,
    modifier: parsed.modifier,
    multiplier: parsed.multiplier,
    unrolled: parsed.unrolled,
    total
  };
  if (d20 && (kept[0].value === 1 || kept[0].value === 20)) {
    result.natural = kept[0].value as 1 | 20;
  }
  if (check) {
    result.success = (check.atLeast === undefined || total >= check.atLeast) && (check.atMost === undefined || total <= check.atMost);
  }
  return result;
}
