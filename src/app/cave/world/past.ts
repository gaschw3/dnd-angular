import { asText, tally } from '../engine/replies';
import { Filters } from '../engine/types';
import { joinList } from '../engine/words';
import { handsAreFull, isGear } from './hands';
import { Body, CaveCtx, CaveState, CaveThing, CaveWorld, Past, ThingId, WayOutId } from './ids';

// what one delve leaves for the next: your body, with everything that was on it, and your best haul

export const NO_PAST: Past = { best: 0, body: null, died: false };

// the cave may have changed since this was saved: a body with no room to lie in is gone, and so are any things that are
export function mendPast(past: Past, world: CaveWorld): Past {
  const { body } = past;
  if (!body || !Object.hasOwn(world.rooms, body.room)) {
    return { ...past, body: null };
  }
  const things = (Array.isArray(body.things) ? body.things : []).filter(thing => Object.hasOwn(world.things, thing));
  return { ...past, body: { room: body.room, gold: Number(body.gold) || 0, things, stone: !!body.stone, ...(body.condition && { condition: body.condition }) } };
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
  name: ({ state }) => (state.past.body?.stone ? 'a new statue' : 'your body'),
  words: ['body', 'corpse', 'bones', 'own', 'myself', 'me'],
  called: ({ past }) => (past.body?.stone ? ['statue', 'new'] : []),
  here: ({ state }) => (state.past.body?.stone ? "There's a new statue here. It's you." : "There's a body here. It's yours."),
  look: ({ state }) => (state.past.body?.stone ? 'A good likeness. Your gear is still on it.' : "You've looked better. Your things are still on you."),
  fixed: true,
  loot: () => true,
  on: { take: lootBody, search: lootBody, open: lootBody },
  spells: {
    dead: "You're right here. Nothing happens."
  }
};

function lootBody(ctx: CaveCtx): string {
  const { state } = ctx;
  const { gold, things } = state.past.body ?? { gold: 0, things: [] };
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
  if (!things.length && !gold) {
    return "You loot your own corpse. There's nothing on it you don't already have.";
  }
  const nameOf = (thing: ThingId) => asText(ctx, ctx.world.things[thing].name);
  const found = [...things.filter(thing => !left.includes(thing)).map(nameOf), ...(gold ? [`${gold} gp`] : [])];
  const overflow = left.length ? ` Your hands are full, so you leave ${joinList(left.map(nameOf))} on the floor.` : '';
  return `You loot your own corpse${found.length ? `: ${found.join(', ')}` : ''}.${overflow}`;
}

function remains({ state, world, placeOf }: CaveCtx, stone: boolean): Body {
  const things = (Object.keys(world.things) as ThingId[]).filter(thing => placeOf(thing) === 'carried' && !world.carried.includes(thing));
  const { mines, poleFeet } = state.facts;
  return { room: state.room, gold: state.gold, things, stone, condition: { sword: mines.sword, charges: mines.charges, poleFeet } };
}

// the end of this delve. the next one can find what's left, if there's anything left
export function die(ctx: CaveCtx, leavesBody = true): string {
  ctx.state.past.body = leavesBody ? remains(ctx, false) : null;
  ctx.state.past.died = true;
  ctx.say('*** You have died ***');
  ctx.say(tally(ctx));
  ctx.end();
  return leavesBody ? 'You start again from the top. Your body is still down there.' : 'You start again from the top. There was nothing left of you.';
}

// not quite dying, but it comes to the same thing
export function turnToStone(ctx: CaveCtx): void {
  ctx.state.past.body = remains(ctx, true);
  ctx.state.past.died = true;
  ctx.say(tally(ctx));
  ctx.leave('petrified', true);
}

// every way out goes through here, to count the gold you got out with
export function escape(ctx: CaveCtx, how: string): string {
  const { state } = ctx;
  const { best } = state.past;
  ctx.earn('escape');
  state.past.best = Math.max(best, state.gold);
  state.past.died = false;
  if (!state.gold) {
    return `${how} You got out with your life, but no gold.`;
  }
  return `${how} You got out with ${state.gold} gp${state.gold > best ? ', your best haul yet' : `. Your best is ${best}`}.`;
}

// the same, for a way out that isn't just a direction
export function climbOut(ctx: CaveCtx, to: WayOutId, how: string, filters?: Filters): string {
  ctx.say(escape(ctx, how));
  ctx.leave(to, true, filters);
  return tally(ctx);
}
