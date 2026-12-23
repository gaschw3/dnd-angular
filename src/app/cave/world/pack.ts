import { CaveThing } from './ids';
import { lightUp, torchIsLit } from './light';

// what you set out with
export const PACK = {
  torch: {
    name: ctx => `a torch (${torchIsLit(ctx) ? 'lit' : 'unlit'})`,
    words: ['torch', 'flint'],
    look: ctx => (torchIsLit(ctx) ? 'Pitch-soaked rags on a stick, burning merrily.' : 'An unlit torch. You have flint, if you want to light it.'),
    use: 'light',
    on: {
      light: ctx => lightUp(ctx, 'torch', 'You strike flint to your torch. Shadows lurch back against the walls, and something in the dark retreats.'),
      drop: "You'd rather hang on to that."
    }
  },
  spellbook: {
    name: 'a well-thumbed spellbook',
    words: ['spellbook', 'spell', 'book'],
    look: 'Your spellbook. It has lots of pages. Try "cast <spell>".',
    on: {
      use: 'Try "cast <spell>".',
      open: 'It falls open to \'Fireball\', which is dog-eared.',
      drop: "You'd be even more lost without it."
    }
  }
} satisfies Record<string, CaveThing>;
