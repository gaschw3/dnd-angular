import { Ids, Place, State, World } from './types';

export function newState<I extends Ids>(world: World<I>, seed: number, seen: readonly I['room'][] = []): State<I> {
  return {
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
    seen: [...seen]
  };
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
    facts: { ...fresh.facts, ...keep(state.facts, (fact, value) => typeof value === typeof (world.facts as Record<string, unknown>)[fact]) },
    feats: Array.isArray(state.feats) ? state.feats.filter(feat => Object.hasOwn(world.points, feat)) : [],
    seen: knownRooms(world, state.seen)
  };
}

function keep<T extends object>(saved: T | undefined, wanted: (key: string, value: unknown) => boolean): Partial<T> {
  return Object.fromEntries(Object.entries(saved ?? {}).filter(([key, value]) => wanted(key, value))) as Partial<T>;
}

// rooms that are still in the cave, so a remembered map survives rooms being renamed or removed
export function knownRooms<I extends Ids>(world: World<I>, saved: unknown): I['room'][] {
  return Array.isArray(saved) ? saved.filter((room): room is I['room'] => typeof room === 'string' && Object.hasOwn(world.rooms, room)) : [];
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
