import { isUnhurt, maxHp } from './combat';
import { CaveCtx, CaveState, CaveThing, Tag } from './ids';
import { isRooted } from './past';
import { isHidden } from './ring';
import { TAGGED_SPELLS } from './spell-tags';

const EVERY_TAG = new Set([...TAGGED_SPELLS.values()].flat());

export const YOU: CaveThing = {
  name: 'yourself',
  words: ['self'],
  // your last body and the one on the shore go by these too, and they're better company
  called: ({ places, room }) => (places.body === room || places.double === room ? [] : ['me', 'myself']),
  look: lookAtYourself,
  fixed: true,
  inTheDark: () => true,
  on: {
    feel: ({ state }) => woundsOf(state),
    search: lookAtYourself,
    give: ctx => ctx.free('You already have that.'),
    take: "You're already coming along.",
    talk: 'You talk to yourself for a bit.',
    pet: 'You give yourself a pat on the head.',
    smell: 'You could use a bath.'
  },
  // the same as not saying who it's for
  spells: Object.fromEntries([...EVERY_TAG, 'harm' as const].map(tag => [tag, castOnYourself])) as Partial<Record<Tag, typeof castOnYourself>>
};

function lookAtYourself({ state, placeOf }: CaveCtx): string {
  if (!state.lit) {
    return `It's too dark to see yourself. ${woundsOf(state)}`;
  }
  const { drained, wardedUntil, oldHalls, veins } = state.facts;
  const signs: [isOn: boolean, sign: string][] = [
    [isHidden(state), "You can't see any of you while the ring is on."],
    [true, woundsOf(state)],
    [placeOf('shirt') === 'carried', "You're wearing a mithral shirt."],
    [state.turns < wardedUntil, 'The air shimmers around you where the ward is.'],
    [!!drained, "You're pale, and sleep doesn't help."],
    [!!oldHalls.stoning, 'Your feet are stone.'],
    [isRooted(state), 'White threads are growing out of your arms.'],
    [veins.cursed, veins.greed >= 8 ? 'There are scales on the backs of your hands.' : 'Your skin is dry, and a little bit gold.'],
    [veins.shadow === 'sold', "You don't have a shadow."],
    [veins.name === 'sold', "You can't remember your name."]
  ];
  return signs.filter(([isOn]) => isOn).map(([, sign]) => sign).join(' ');
}

function woundsOf(state: CaveState): string {
  if (isUnhurt(state)) {
    return "You aren't hurt.";
  }
  const left = state.facts.hp / maxHp(state);
  return left > 0.5 ? 'You have a few cuts and bruises.' : left > 0.25 ? "You're bloodied." : "You're barely standing.";
}

function castOnYourself(ctx: CaveCtx): string | null {
  if (ctx.direct !== 'you') {
    return null;
  }
  const { id, level, tags } = ctx.spell!;
  if (!tags.includes('harm')) {
    ctx.cast(id);
    return '';
  }
  // that one gets you anyway
  if (id === 'fireball') {
    return '';
  }
  ctx.state.facts.mana += level;
  return ctx.free('You think better of it.');
}
