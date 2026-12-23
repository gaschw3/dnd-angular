import { asText, tally } from '../engine/replies';
import { Filters } from '../engine/types';
import { joinList } from '../engine/words';
import { handsAreFull, isGear } from './hands';
import { Body, CaveCtx, CaveState, CaveThing, CaveWorld, Past, ThingId, WayOutId } from './ids';

// what one delve leaves for the next: your body, with everything that was on it, and your best haul

export const NO_PAST: Past = { best: 0, body: null, died: false, wall: [], chalked: false };

const MAX_WALL = 4;

// the cave may have changed since this was saved: a body with no room to lie in is gone, and so are any things that are
export function mendPast(past: Past, world: CaveWorld): Past {
  const wall = Array.isArray(past.wall) ? past.wall.filter((line): line is string => typeof line === 'string').slice(-MAX_WALL) : [];
  const chalked = !!past.chalked;
  const { body } = past;
  if (!body || !Object.hasOwn(world.rooms, body.room)) {
    return { ...past, body: null, wall, chalked };
  }
  const things = (Array.isArray(body.things) ? body.things : []).filter(thing => Object.hasOwn(world.things, thing));
  return {
    ...past,
    wall,
    chalked,
    body: { room: body.room, gold: Number(body.gold) || 0, things, stone: !!body.stone, ...(body.dragon && { dragon: true }), ...(body.condition && { condition: body.condition }) }
  };
}

export function layOutBody(state: CaveState): void {
  const { body } = state.past;
  if (body) {
    state.places.body = body.room;
    body.things.forEach(thing => (state.places[thing] = 'nowhere'));
    const { condition, things } = body;
    if (condition && things.includes('sword')) {
      state.facts.mines.sword = condition.sword;
    }
    if (condition && things.includes('wand')) {
      state.facts.mines.charges = condition.charges;
    }
    if (condition && things.includes('pole')) {
      state.facts.poleFeet = condition.poleFeet;
    }
  }
}

export const BODY: CaveThing = {
  name: ({ state }) => (state.past.body?.dragon ? 'a dragon' : state.past.body?.stone ? 'a new statue' : 'your body'),
  words: ['body', 'corpse', 'bones', 'own', 'myself', 'me'],
  called: ({ past }) => (past.body?.dragon ? ['dragon', 'things', 'gear'] : past.body?.stone ? ['statue', 'new'] : []),
  here: ({ state }) =>
    state.past.body?.dragon ? "There's a dragon asleep on the gold. It's you." : state.past.body?.stone ? "There's a new statue here. It's you." : "There's a body here. It's yours.",
  look: ({ state }) =>
    state.past.body?.dragon ? "It's curled up on top of your things." : state.past.body?.stone ? 'A good likeness. Your gear is still on it.' : "You've looked better. Your things are still on you.",
  fixed: true,
  loot: () => true,
  on: { take: lootBody, search: lootBody, open: lootBody },
  spells: {
    dead: "You're right here. Nothing happens."
  }
};

function lootBody(ctx: CaveCtx): string {
  const { state } = ctx;
  const { gold, things, dragon } = state.past.body ?? { gold: 0, things: [] };
  state.gold += gold;
  const left: ThingId[] = [];
  for (const thing of things) {
    const fits = !isGear(thing) || !handsAreFull(ctx);
    ctx.put(thing, fits ? 'carried' : state.room);
    if (!fits) {
      left.push(thing);
    }
  }
  ctx.put('body', 'nowhere');
  state.past.body = null;
  if (!things.length && !gold && !dragon) {
    return "You loot your own corpse. There's nothing on it you don't already have.";
  }
  const nameOf = (thing: ThingId) => asText(ctx, ctx.world.things[thing].name);
  const found = [...things.filter(thing => !left.includes(thing)).map(nameOf), ...(gold ? [`${gold} gp`] : [])];
  const overflow = left.length ? ` Your hands are full, so you leave ${joinList(left.map(nameOf))} on the floor.` : '';
  if (dragon) {
    return `You pull your things out from under the dragon${found.length ? `: ${found.join(', ')}` : ''}.${overflow} When you look up, there isn't a dragon there.`;
  }
  return `You loot your own corpse${found.length ? `: ${found.join(', ')}` : ''}.${overflow}`;
}

function remains({ state, world, placeOf }: CaveCtx, stone: boolean): Body {
  const things = (Object.keys(world.things) as ThingId[]).filter(thing => placeOf(thing) === 'carried' && !world.carried.includes(thing));
  const { mines, poleFeet } = state.facts;
  return { room: state.room, gold: state.gold, things, stone, condition: { sword: mines.sword, charges: mines.charges, poleFeet } };
}

function scratch(past: Past, note?: string): void {
  if (!note) {
    return;
  }
  // keep the most recent warnings, without repeating one
  past.wall = [...past.wall.filter(line => line !== note), note].slice(-MAX_WALL);
}

// the end of this delve. the next one can find what's left, if there's anything left
export function die(ctx: CaveCtx, leavesBody = true, note?: string): string {
  ctx.state.past.body = leavesBody ? remains(ctx, false) : null;
  ctx.state.past.died = true;
  scratch(ctx.state.past, note);
  ctx.say('*** You have died ***', 'danger');
  ctx.say(tally(ctx));
  ctx.end();
  return leavesBody ? 'You start again from the top. Your body is still down there.' : 'You start again from the top. There was nothing left of you.';
}

// you'll be asleep on the gold the next time you're here
export function becomeDragon(ctx: CaveCtx): string {
  ctx.state.past.body = { ...remains(ctx, false), room: 'hoard', dragon: true };
  ctx.state.past.died = true;
  scratch(ctx.state.past, "DON'T TAKE SO MUCH");
  ctx.say('*** You have become a dragon ***', 'danger');
  ctx.say(tally(ctx));
  ctx.end();
  return 'You start again from the top. The monster you became is still down there.';
}

// not quite dying, but it comes to the same thing
export function turnToStone(ctx: CaveCtx): void {
  ctx.state.past.body = remains(ctx, true);
  ctx.state.past.died = true;
  scratch(ctx.state.past, "DON'T LOOK AT THE LIZARD");
  ctx.say(tally(ctx));
  ctx.leave('petrified', true);
}

// every way out goes through here, to count the gold you got out with
export function escape(ctx: CaveCtx, how: string): string {
  const { state } = ctx;
  const { best } = state.past;
  ctx.earn('escape');
  state.past.died = false;
  if (!state.gold) {
    return `${how} You got out with your life, but no gold.`;
  }
  if (state.facts.veins.name === 'sold') {
    return `${how} Someone got out with ${state.gold} gp, but there's no name to put it under. Your best is ${best}.`;
  }
  state.past.best = Math.max(best, state.gold);
  return `${how} You got out with ${state.gold} gp${state.gold > best ? ', your best haul yet' : `. Your best is ${best}`}.`;
}

// what comes of eating in the orchard
export function isRooted({ facts }: CaveState): boolean {
  return facts.veins.fruit === 'eaten';
}

const ROOTED = 'The white threads pull tight, and your legs won\'t take you any closer to daylight.';

export function threadsHold({ state, verb, direction, exits }: CaveCtx): string | null {
  const exit = verb === 'go' && direction && exits()[direction];
  return isRooted(state) && typeof exit === 'object' && 'out' in exit ? ROOTED : null;
}

// the same, for a way out that isn't just a direction
export function climbOut(ctx: CaveCtx, to: WayOutId, how: string, filters?: Filters): string {
  if (isRooted(ctx.state)) {
    return ROOTED;
  }
  ctx.say(escape(ctx, how));
  ctx.leave(to, true, filters);
  return tally(ctx);
}
