import { CaveCtx, CaveState, CaveThing } from './ids';

// the one from the black pool. see combat.ts for who it hides you from

export function isHidden({ facts, places }: CaveState): boolean {
  return facts.mines.ring === 'worn' && places.ring === 'carried';
}

// still lying in the dark, rather than on your last body
export function ringIsLost({ facts, places, past }: CaveState): boolean {
  return facts.mines.ring === 'lost' && (places.ring ?? 'nowhere') === 'nowhere' && !past.body?.things.includes('ring');
}

export const RING: CaveThing = {
  name: ({ state }) => (isHidden(state) ? 'a gold ring (worn)' : 'a gold ring'),
  words: ['ring', 'precious'],
  look: ({ state }) => (isHidden(state) ? "You can't see it. You can't see your hand, either." : "It's plain gold, and heavier than it looks."),
  use: 'wear',
  on: {
    wear: putOnRing,
    take: ({ state }) => {
      if (!isHidden(state)) {
        return null;
      }
      state.facts.mines.ring = 'found';
      return 'You take the ring off, and you can see your hands again.';
    },
    drop: ({ state }) => {
      state.facts.mines.ring = 'found';
      return null;
    },
    throw: ({ state }) => {
      state.facts.mines.ring = 'found';
      return null;
    }
  },
  spells: { detect: 'The ring glows brightly, in blue and purple.' }
};

function putOnRing(ctx: CaveCtx): string {
  if (isHidden(ctx.state)) {
    return ctx.free("You're already wearing it.");
  }
  ctx.put('ring', 'carried');
  ctx.state.facts.mines.ring = 'worn';
  return 'You put the ring on, and you disappear (Obviously).';
}
