import { DIRECTIONS, Ids, Place, Room, State, World } from './types';

// what outlives a delve
export type Kept<I extends Ids> = Pick<State<I>, 'seen' | 'earned' | 'waysOut' | 'past'>;

export function newState<I extends Ids>(world: World<I>, seed: number, kept: Partial<Kept<I>> = {}): State<I> {
  const state: State<I> = {
    version: world.version,
    seed,
    turns: 0,
    room: world.start,
    lit: false,
    wasLit: false,
    gold: 0,
    places: {},
    facts: structuredClone(world.facts),
    feats: [],
    seen: [...(kept.seen ?? [])],
    earned: [...(kept.earned ?? [])],
    waysOut: [...(kept.waysOut ?? [])],
    past: structuredClone(kept.past ?? world.past)
  };
  world.begin?.(state, world);
  return state;
}

// undefined when there's no save, or it's from a cave that has since changed too much to pick up again. smaller changes
// are patched over: what the cave no longer has is dropped, and what's new to it starts as it would in a new game
export function readState<I extends Ids>(world: World<I>, saved: unknown): State<I> | undefined {
  const state = saved as State<I> | null | undefined;
  if (typeof state !== 'object' || state?.version !== world.version || !Object.hasOwn(world.rooms, state.room)) {
    return undefined;
  }
  const fresh = newState(world, state.seed);
  const isPlace = (place: unknown) => place === 'carried' || place === 'nowhere' || Object.hasOwn(world.rooms, place as string);
  return {
    ...fresh,
    ...state,
    places: keep(state.places, (thing, place) => Object.hasOwn(world.things, thing) && isPlace(place)),
    facts: patch(world.facts, state.facts),
    feats: known(world.points, state.feats),
    ...readKept(world, state)
  };
}

export function readKept<I extends Ids>(world: World<I>, saved: unknown): Kept<I> {
  const { seen, earned, waysOut, past } = (saved ?? {}) as Partial<Record<keyof Kept<I>, unknown>>;
  const patched = patch(world.past, past as I['past'] | undefined);
  return { seen: known(world.rooms, seen), earned: known(world.points, earned), waysOut: known(world.waysOut, waysOut), past: world.mendPast?.(patched, world) ?? patched };
}

// the saved values that still fit, and the defaults for the rest, all the way down
function patch<T extends object>(defaults: T, saved: T | undefined): T {
  const patched = structuredClone(defaults) as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved ?? {})) {
    const fallback = patched[key];
    if (typeof value === typeof fallback) {
      patched[key] = isGroup(fallback) ? patch(fallback, value as object) : value;
    }
  }
  return patched as T;
}

// facts under a heading of their own. an object that starts out empty is a tally, whose keys can't be known ahead of time
function isGroup(value: unknown): value is object {
  return typeof value === 'object' && !!value && !Array.isArray(value) && !!Object.keys(value).length;
}

function keep<T extends object>(saved: T | undefined, wanted: (key: string, value: unknown) => boolean): Partial<T> {
  return Object.fromEntries(Object.entries(saved ?? {}).filter(([key, value]) => wanted(key, value))) as Partial<T>;
}

// what's still in the cave, so a remembered map survives rooms being renamed or removed
function known<K extends string>(among: Readonly<Record<K, unknown>>, saved: unknown): K[] {
  return Array.isArray(saved) ? saved.filter((id): id is K => typeof id === 'string' && Object.hasOwn(among, id)) : [];
}

export function placeOf<I extends Ids>(world: World<I>, state: State<I>, thing: I['thing']): Place<I> {
  const moved = state.places[thing];
  if (moved !== undefined) {
    return moved;
  }
  if (world.carried.includes(thing)) {
    return 'carried';
  }
  const rooms = Object.keys(world.rooms) as I['room'][];
  return rooms.find(room => world.rooms[room].things?.includes(thing)) ?? 'nowhere';
}

// the ways on from a room, skipping ones you haven't found
export function exitsOf<I extends Ids>(world: World<I>, state: State<I>, room: I['room']): Room<I>['exits'] {
  const { exits } = world.rooms[room];
  return Object.fromEntries(
    DIRECTIONS.flatMap(direction => {
      const exit = exits[direction];
      return !exit || (typeof exit === 'object' && 'hidden' in exit && exit.hidden?.(state)) ? [] : [[direction, exit]];
    })
  );
}
