import { lamplighterIsHere } from './combat';
import { CaveCtx, CaveReply, CaveThing } from './ids';
import { lightUp, torchIsLit } from './light';

const TORCH_STAYS = "You'd rather hang on to that.";
const BOOK_STAYS = "You'd be even more lost without it.";
// a torch is only held to the coals, not thrown on them
const keepTorch: CaveReply = ctx => (ctx.indirect === 'coals' ? null : TORCH_STAYS);

// what you set out with. none of it can be left behind
export const PACK = {
  torch: {
    name: ctx => `a torch (${torchIsLit(ctx) ? 'lit' : 'unlit'})`,
    words: ['torch', 'flint'],
    called: ({ lit }) => (lit ? ['light', 'lights'] : []),
    look: ctx => (torchIsLit(ctx) ? 'Pitch-soaked rags on a stick, burning merrily.' : 'An unlit torch. You have flint, if you want to light it.'),
    use: 'light',
    on: {
      light: ctx => lightUp(ctx, 'torch', 'You strike flint to your torch. Shadows lurch back against the walls, and something in the dark retreats.'),
      douse: douseLight,
      drop: TORCH_STAYS,
      throw: keepTorch,
      give: keepTorch
    }
  },
  spellbook: {
    name: 'a well-thumbed spellbook',
    words: ['spellbook', 'spell', 'spells', 'book'],
    look: readSpellbook,
    on: {
      use: 'Try "cast <spell>".',
      open: 'It falls open to \'Fireball\', which is dog-eared.',
      drop: BOOK_STAYS,
      throw: BOOK_STAYS,
      give: BOOK_STAYS
    }
  }
} satisfies Record<string, CaveThing>;

// a spell's light goes the same way
function douseLight(ctx: CaveCtx): string {
  const { state } = ctx;
  if (!state.lit) {
    return ctx.free("It isn't lit.");
  }
  if (lamplighterIsHere(ctx)) {
    return ctx.free('"Leave it lit," says the Lamplighter.');
  }
  ctx.say(torchIsLit(ctx) ? 'You put out your torch.' : 'You let your light go out.');
  state.lit = false;
  ctx.describe();
  return '';
}

export function readSpellbook({ state }: CaveCtx): string {
  return `Your spellbook. It has every spell there is, like Light, Detect Magic and Speak with Dead. Each one costs its level in mana, and you have ${state.facts.mana}. Try "cast <spell>".`;
}
