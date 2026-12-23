import { bareName, handful, handsAreFull, isGear } from './hands';
import { CaveCtx, CaveReply, CaveState, CaveThing } from './ids';
import { die } from './past';

const DARK_STEPS_TO_GRUE = 3;
const BOOT_GOLD = 40;
const STIRS = 'The breathing stops for a moment.';

// at home, it's close enough to touch
const inNest = ({ room }: CaveState) => room === 'nest';
const isFriend = ({ facts }: CaveState) => facts.veins.grue === 'friend';
// a friend keeps you company wherever it's dark
const isClose = (state: CaveState) => inNest(state) || (isFriend(state) && !state.lit);

export const GRUE: CaveThing = {
  name: 'a grue',
  words: ['grue'],
  look: ({ state }) => {
    if (isClose(state)) {
      return state.lit ? 'You wish you hadn\'t.' : 'It\'s too dark to see it, but you can hear it.';
    }
    return isFriend(state) ? 'The grue keeps out of your light, but not very far.' : 'The grue keeps well away from your light.';
  },
  fixed: true,
  inTheDark: isClose,
  on: {
    attack: upClose(ctx => wakeGrue(ctx, 'You hit something furry.')),
    prod: upClose(ctx => wakeGrue(ctx, 'You poke something furry.')),
    talk: upClose(ctx => (isFriend(ctx.state) ? 'The grue growls at you, but in a friendly way.' : wakeGrue(ctx, 'You say hello.'))),
    pet: upClose(ctx => (isFriend(ctx.state) ? 'It\'s furry, and it purrs.' : wakeGrue(ctx, 'It\'s furry.'))),
    feel: upClose(ctx => (isFriend(ctx.state) ? 'It\'s furry, and it purrs.' : wakeGrue(ctx, 'It\'s furry.'))),
    give: upClose(ctx => (ctx.direct === 'ring' ? returnRing(ctx) : 'Something sniffs it, and gives it back.')),
    throw: upClose(ctx => (ctx.direct === 'ring' ? returnRing(ctx) : null))
  },
  spells: {
    // away from its nest, only if you mean it
    harm: upClose(ctx => (inNest(ctx.state) || ctx.direct === 'grue' ? wakeGrue(ctx, 'Something in the dark yelps.') : null)),
    speak: upClose(({ state }) => (isFriend(state) ? '"Friend," says something in the dark.' : '"Mine," says something in the dark. "It took my ring."'))
  }
};

export const BOOTS: CaveThing = {
  name: 'the nest',
  words: ['nest', 'boot', 'boots', 'bones', 'throne', 'pile', 'gold'],
  // whatever the hands gave it is in here too
  called: ({ facts }) => (facts.veins.toll ? [facts.veins.toll] : []),
  look: ({ state }) => (state.lit ? 'It\'s all boots, and none of them match.' : 'It\'s too dark to see, but there\'s a lot of it.'),
  sound: ({ state }) => (state.facts.veins.grue === 'friend' ? 'purring' : 'slow breathing'),
  fixed: true,
  inTheDark: () => true,
  on: { take: gropeAround, feel: gropeAround, search: gropeAround }
};

// in the dark you can't really get anywhere, and wandering or resting too long is the end of you
export function grueWatches(ctx: CaveCtx): string | null {
  const { state, verb } = ctx;
  if (state.lit) {
    state.facts.darkSteps = 0;
    return null;
  }
  // it's already here
  if (inNest(state) || (verb !== 'go' && verb !== 'wait' && verb !== 'rest')) {
    return null;
  }
  if (isFriend(state)) {
    ctx.say('Something furry walks next to you in the dark.');
    return null;
  }
  state.facts.darkSteps++;
  if (state.facts.darkSteps < DARK_STEPS_TO_GRUE) {
    return verb === 'go' ? 'You stumble blindly through the dark. Something follows.' : 'Time passes. Something in the dark grows hungrier.';
  }
  ctx.say(
    verb === 'go'
      ? 'Oh no! You have walked into the slavering fangs of a grue!'
      : 'Oh no! You were eaten by a grue while you rested!',
    'danger'
  );
  return `${die(ctx, true, 'LIGHT THE TORCH FIRST')} Try a light next time.`;
}

// --- its nest ---
// things to feel for, and every one of them makes a noise
export function gropeAround(ctx: CaveCtx): string {
  const { state } = ctx;
  const { veins, looted } = state.facts;
  const { toll } = veins;
  let found = 'You feel around, and find nothing but old boots.';
  if (toll && ctx.placeOf(toll) === 'nest') {
    const name = bareName(ctx, toll);
    if (isGear(toll) && handsAreFull(ctx)) {
      return ctx.free(`Your hand closes on your ${name}, but your arms are full (${handful(ctx)}).`);
    }
    ctx.put(toll, 'carried');
    ctx.earn('nest');
    found = `You feel around, and your hand closes on your ${name}.`;
  } else if (!looted.includes('boots')) {
    looted.push('boots');
    state.gold += BOOT_GOLD;
    ctx.earn('nest');
    found = `You feel around, and find a boot with ${BOOT_GOLD} gp in it.`;
  }
  if (veins.grue !== 'asleep') {
    return found;
  }
  veins.gropes++;
  return ctx.roll('1d6') <= veins.gropes ? wakeGrue(ctx, found) : `${found} ${STIRS}`;
}

export function wakeGrue(ctx: CaveCtx, how: string): string {
  const { veins } = ctx.state.facts;
  if (veins.grue !== 'asleep') {
    return how;
  }
  veins.grue = 'awake';
  veins.stirred = ctx.state.turns;
  ctx.interrupt();
  return `${how} The breathing stops, and something stands up.`;
}

// after every turn you spend in there
export function grueAtHome(ctx: CaveCtx): string | null {
  const { state } = ctx;
  const { veins } = state.facts;
  const wasLit = state.lit;
  state.lit = false;
  if (isFriend(state)) {
    return wasLit ? 'The grue blows out your light.' : null;
  }
  const isComing = veins.grue === 'awake' && state.turns > veins.stirred;
  if (wasLit) {
    ctx.say(wakeGrue(ctx, 'The grue puts out your light.'));
  }
  if (isComing) {
    ctx.say('Oh no! You have been eaten by a grue, in its own home!', 'danger');
    return die(ctx, false, "DON'T WAKE IT");
  }
  return null;
}

// it did say PLEASE RETURN
export function returnRing(ctx: CaveCtx): string | null {
  if (ctx.placeOf('ring') !== 'carried') {
    return null;
  }
  const { mines, veins } = ctx.state.facts;
  mines.ring = 'found';
  veins.grue = 'friend';
  ctx.put('ring', 'nowhere');
  ctx.earn('grue');
  return 'Something takes the ring out of your hand, very gently. After a while, it starts to purr.';
}

function upClose(reply: (ctx: CaveCtx) => string | null): CaveReply {
  return ctx => (isClose(ctx.state) ? reply(ctx) : null);
}
