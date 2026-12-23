import { Ids, Room, Thing, World } from '../engine/types';

// Every room and thing by name, one pair of lists per area. The area files are checked against these, so a typo'd
// exit, a missing room or one that isn't listed here all fail the build.
export const UPPER_CAVE_ROOMS = ['cave', 'carvings', 'stream', 'hollow'] as const;
export const UPPER_CAVE_THINGS = ['chimney', 'passages', 'carving', 'water', 'coins', 'crack', 'chest', 'root'] as const;

// not tied to any one area
export const COMMON_THINGS = ['torch', 'spellbook', 'grue'] as const;

export type RoomId = (typeof UPPER_CAVE_ROOMS)[number];
export type ThingId = (typeof UPPER_CAVE_THINGS)[number] | (typeof COMMON_THINGS)[number];
export type Feat = 'light' | 'carving' | 'gold' | 'hollow' | 'mimic' | 'escape';
export type WayOutId = 'home';

export const DAMAGE_TAGS = [
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'
] as const;
export type DamageTag = (typeof DAMAGE_TAGS)[number];

// what spells do, for rooms and things to react to. spell-tags.ts says which spells have which;
// damage types and 'harm' (any damage at all) come from the spell list itself
export type Tag =
  | DamageTag
  | 'harm'
  | 'breathe'
  | 'charm'
  | 'climb'
  | 'dark'
  | 'dead'
  | 'detect'
  | 'dig'
  | 'dispel'
  | 'fear'
  | 'feather'
  | 'flee'
  | 'fly'
  | 'fog'
  | 'food'
  | 'heal'
  | 'hide'
  | 'illusion'
  | 'light'
  | 'omen'
  | 'path'
  | 'plants'
  | 'reveal'
  | 'shape'
  | 'shelter'
  | 'silence'
  | 'size'
  | 'sleep'
  | 'speak'
  | 'summon'
  | 'teleport'
  | 'time'
  | 'unlock'
  | 'ward'
  | 'water'
  | 'weather'
  | 'wind';

export interface Facts {
  darkSteps: number; // how long the grue's been following
  lightFrom: 'torch' | 'spell'; // while there's a light at all
  antimagicUntil: number; // the turn spells start working again
  mimic: 'chest' | 'awake' | 'dead';
  coins: 'there' | 'taken';
}

export interface CaveIds extends Ids {
  room: RoomId;
  thing: ThingId;
  tag: Tag;
  feat: Feat;
  wayOut: WayOutId;
  facts: Facts;
}

export type CaveRoom = Room<CaveIds>;
export type CaveThing = Thing<CaveIds>;
export type CaveWorld = World<CaveIds>;
