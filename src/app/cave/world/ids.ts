import { Ctx, Ids, Reply, Room, State, Thing, World } from '../engine/types';

// Every room and thing by name, one pair of lists per area. The area files are checked against these, so a typo'd
// exit, a missing room or one that isn't listed here all fail the build.
export const UPPER_CAVE_ROOMS = ['cave', 'carvings', 'stream', 'hollow', 'camp', 'nook'] as const;
export const UPPER_CAVE_THINGS = [
  'chimney', 'passages', 'carving', 'water', 'coins', 'crack', 'chest', 'root', 'ashes', 'bedroll', 'note', 'sword', 'pack'
] as const;

export const OLD_HALLS_ROOMS = [
  'landing', 'hall', 'pit', 'crossing', 'corridor', 'garden', 'face', 'guardroom', 'storeroom', 'chapel', 'crypt', 'vault'
] as const;
export const OLD_HALLS_THINGS = [
  'draft', 'lamplighter', 'floor', 'pile', 'spotless', 'cube', 'statues', 'goblet', 'basilisk', 'mouth', 'emeralds', 'goblin', 'door',
  'potion', 'sack', 'altar', 'inscription', 'niches', 'tomb', 'skeleton', 'coffer'
] as const;

// what's in the abandoned pack
export const GEAR = ['pole', 'rope', 'chalk', 'oil', 'spikes', 'mirror', 'rations', 'crowbar'] as const;

// these turn up anywhere in the old halls
export const WANDERERS = ['rat', 'stirge', 'zombie'] as const;

// not tied to any one area
export const COMMON_THINGS = ['torch', 'spellbook', 'grue', 'body'] as const;

export type RoomId = (typeof UPPER_CAVE_ROOMS)[number] | (typeof OLD_HALLS_ROOMS)[number];
export type ThingId =
  | (typeof UPPER_CAVE_THINGS)[number]
  | (typeof OLD_HALLS_THINGS)[number]
  | (typeof GEAR)[number]
  | (typeof WANDERERS)[number]
  | (typeof COMMON_THINGS)[number];
// anything with hit points; monsters.ts has their numbers
export type MonsterId = 'chest' | 'cube' | 'basilisk' | 'goblin' | 'skeleton' | (typeof WANDERERS)[number];
export type Feat = 'light' | 'carving' | 'gold' | 'hollow' | 'mimic' | 'escape' | 'halls' | 'secret' | 'cube' | 'vault' | 'basilisk';
export type WayOutId = 'home' | 'petrified';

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

export interface CombatFacts {
  hp: number;
  mana: number;
  wounds: Partial<Record<MonsterId, number>>; // damage done so far
  calm: MonsterId[]; // asleep, charmed or otherwise not fighting
  struck: number; // the last turn the monsters had their go
  wardedUntil: number; // the turn a protective spell wears off
}

export interface UpperCaveFacts {
  mimic: 'chest' | 'awake' | 'dead';
}

export interface OldHallsFacts {
  hollowDoor: boolean; // whether each secret door has been found
  vaultDoor: boolean;
  lamplighter: 'waiting' | 'hired' | 'dead';
  pit: 'covered' | 'open';
  cube: 'hidden' | 'around' | 'loose' | 'dead'; // around you, that is
  basilisk: 'asleep' | 'awake' | 'stone' | 'dead';
  stoning: number; // how far along you are
  goblin: 'dicing' | 'paid' | 'angry';
  purse: number; // the goblin's gold
  door: 'stuck' | 'open';
  tomb: 'shut' | 'open';
  coffer: 'trapped' | 'safe';
  balked: boolean; // whether the Lamplighter has said no to the green face
}

export interface GearFacts {
  rope: 'coiled' | 'tied'; // down the crack by the stream
  poleFeet: number;
  spiked: RoomId | ''; // the room that's safe to rest in
}

// each area has a heading of its own, so that two of them can both have a door
export interface Facts extends CombatFacts, GearFacts {
  upperCave: UpperCaveFacts;
  oldHalls: OldHallsFacts;
  looted: ThingId[]; // treasure you've already had; see treasure.ts
  darkSteps: number; // how long the grue's been following
  lightFrom: 'torch' | 'spell'; // while there's a light at all
  antimagicUntil: number; // the turn spells start working again
}

// what one delve leaves for the next
export interface Past {
  best: number; // the most gold you've got out with
  body: Body | null; // yours, until you find it
}
export interface Body {
  room: RoomId;
  gold: number;
  things: ThingId[];
  stone: boolean;
}

export interface CaveIds extends Ids {
  room: RoomId;
  thing: ThingId;
  tag: Tag;
  feat: Feat;
  wayOut: WayOutId;
  facts: Facts;
  past: Past;
}

export type CaveCtx = Ctx<CaveIds>;
export type CaveState = State<CaveIds>;
export type CaveReply = Reply<CaveIds>;
export type CaveRoom = Room<CaveIds>;
export type CaveThing = Thing<CaveIds>;
export type CaveWorld = World<CaveIds>;
