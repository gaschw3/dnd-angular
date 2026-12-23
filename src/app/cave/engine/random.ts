// mulberry32: a small seeded generator. The seed lives in the saved state, so a game replays exactly from its seed
// and reloading the page can't change a roll.
export function nextRandom(state: { seed: number }): number {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(state.seed ^ (state.seed >>> 15), 1 | state.seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
