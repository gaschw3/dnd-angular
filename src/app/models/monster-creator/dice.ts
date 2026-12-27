export const averageDie = (sides: number): number => (sides + 1) / 2;

const DIE_SIZES = [6, 8, 10, 12];
const SMALL_DIE_SIZES = [4, ...DIE_SIZES]; // d4s would pile up in bigger rolls

// '2d6 + 3', '1d4 - 1' or '3d8'
export function formatDice(count: number, sides: number, modifier = 0): string {
  const sign = modifier < 0 ? '-' : '+';
  return `${count}d${sides}${modifier ? ` ${sign} ${Math.abs(modifier)}` : ''}`;
}

export function averageRoll(count: number, sides: number, modifier = 0): number {
  return Math.max(0, Math.floor(count * averageDie(sides)) + modifier);
}

const CLOSE_ENOUGH = 0.15;

// '10 ({@damage 2d6 + 3})', as close to the target as the dice allow
// another die size stands in when the usual one would land too far off, which mostly happens at low CRs
export function damageText(target: number, usualDie: number, modifier = 0): string {
  const roll = (die: number) => {
    const count = Math.max(1, Math.round((target - modifier) / averageDie(die)));
    return { count, die, miss: Math.abs(count * averageDie(die) + modifier - target) };
  };
  let best = roll(usualDie);
  if (best.miss > target * CLOSE_ENOUGH) {
    best = (target <= 6 ? SMALL_DIE_SIZES : DIE_SIZES).map(roll).reduce((closest, option) => (option.miss < closest.miss ? option : closest), best);
  }
  return `${averageRoll(best.count, best.die, modifier)} ({@damage ${formatDice(best.count, best.die, modifier)}})`;
}
