import { CaveCtx, CaveState } from './ids';

// whether an Antimagic Field is still going
export function isMagicOut({ facts, turns }: CaveState): boolean {
  return turns <= facts.antimagicUntil;
}

export function antimagicHolds({ state, verb }: CaveCtx): string | null {
  return verb === 'cast' && isMagicOut(state) ? 'The spell fizzles in the antimagic field.' : null;
}
