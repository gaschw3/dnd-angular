import { Ctx, Direction, Ids, Reply, Room, State, Thing, World } from '../engine/types';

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

export const MINES_ROOMS = ['pillars', 'scrap', 'records', 'armory', 'strongroom', 'quietHall', 'pool', 'forge', 'dock'] as const;
export const MINES_THINGS = [
  'signs', 'columns', 'heap', 'pipe', 'rust', 'journal', 'grave', 'sitter', 'well', 'troll', 'racks', 'shirt', 'armor', 'gate', 'key', 'ingot',
  'wand', 'lift', 'riddle', 'lake', 'boat', 'fishbones', 'watcher', 'ring', 'coals', 'bellows', 'smith', 'cart', 'tunnel', 'crate', 'bottle'
] as const;

// the bridge out of the mines, what's on the other side of it, and what's underneath
export const CHASM_ROOMS = ['bridge', 'mine', 'engineRoom'] as const;
export const CHASM_THINGS = ['span', 'railing', 'whip', 'seam', 'pickaxe', 'balrog', 'engine', 'dials', 'lever'] as const;

export const VEINS_ROOMS = [
  'arch', 'river', 'shore', 'market', 'orchard', 'glass', 'loom', 'squeeze', 'boiling', 'roots', 'hoard', 'nest'
] as const;
export const VEINS_THINGS = [
  'hands', 'ferryman', 'blackWater', 'shades', 'double', 'follower', 'drow', 'stalls', 'yourName', 'yourShadow', 'mushrooms', 'fruit', 'threads',
  'archaean', 'machine', 'tape', 'crank', 'suits', 'holes', 'hotWater', 'serpent', 'greatRoots', 'heapOfGold', 'dent', 'scales', 'boots'
] as const;

// what's in the abandoned pack
export const GEAR = ['pole', 'rope', 'chalk', 'oil', 'spikes', 'mirror', 'rations', 'crowbar'] as const;

// these turn up anywhere below the upper cave
export const WANDERERS = ['rat', 'stirge', 'zombie'] as const;
// and these instead, once you're in the Veins. the shadow only if you've sold it, and then it turns up anywhere
export const VEINS_WANDERERS = ['crawler', 'darkmantle', 'shadow'] as const;

// not tied to any one area
export const COMMON_THINGS = ['torch', 'spellbook', 'grue', 'body', 'you'] as const;

export type RoomId = (typeof UPPER_CAVE_ROOMS)[number] | (typeof OLD_HALLS_ROOMS)[number] | (typeof MINES_ROOMS)[number] | (typeof CHASM_ROOMS)[number]
  | (typeof VEINS_ROOMS)[number];
export type ThingId =
  | (typeof UPPER_CAVE_THINGS)[number]
  | (typeof OLD_HALLS_THINGS)[number]
  | (typeof MINES_THINGS)[number]
  | (typeof CHASM_THINGS)[number]
  | (typeof VEINS_THINGS)[number]
  | (typeof GEAR)[number]
  | (typeof WANDERERS)[number]
  | (typeof VEINS_WANDERERS)[number]
  | (typeof COMMON_THINGS)[number];
// anything with hit points; monsters.ts has their numbers
export type MonsterId =
  | 'chest' | 'cube' | 'basilisk' | 'goblin' | 'skeleton' | 'rust' | 'armor' | 'smith' | 'troll' | 'watcher' | 'balrog'
  | (typeof WANDERERS)[number]
  | (typeof VEINS_WANDERERS)[number];
export type Feat =
  | 'light' | 'carving' | 'gold' | 'hollow' | 'mimic' | 'escape' | 'halls' | 'secret' | 'cube' | 'vault' | 'basilisk'
  | 'mines' | 'rust' | 'armor' | 'riddle' | 'forge' | 'ring' | 'troll' | 'balrog' | 'engine'
  | 'veins' | 'shade' | 'bargain' | 'archaean' | 'tape' | 'dragon' | 'nest' | 'grue';
export type WayOutId = 'home' | 'petrified' | 'spells' | 'items' | 'ironHowl' | 'koan' | 'vamasMaw' | 'worldTree' | 'hoardBuilder';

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
  drained: number; // off your maximum hit points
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
  shoves: number; // at the door, that didn't open it
  tomb: 'shut' | 'open';
  coffer: 'trapped' | 'safe';
  balked: boolean; // whether the Lamplighter has said no to the green face
}

export interface MinesFacts {
  rust: 'eating' | 'friend' | 'angry' | 'full'; // the rust monster
  armor: 'standing' | 'awake' | 'dead';
  gate: 'shut' | 'open' | 'gone';
  riddle: 'unasked' | 'asked' | 'solved';
  letters: boolean; // whether you've read the ones on the riddle door
  forge: 'cold' | 'lit' | 'roaring';
  smith: 'still' | 'working' | 'angry';
  sword: 'notched' | 'sharp';
  glowing: boolean; // the sword, near goblins
  charges: number; // left in the wand
  ring: 'lost' | 'found' | 'worn';
  watcher: 'asleep' | 'awake' | 'dead'; // in the water
  waded: boolean;
  troll: 'asleep' | 'climbing' | 'awake' | 'stone';
  burnt: boolean; // the troll, which stops it healing
}

export interface ChasmFacts {
  bridge: 'whole' | 'broken';
  digs: number; // how greedily you've delved
  balrog: 'asleep' | 'climbing' | 'awake' | 'gone';
  whipped: number; // the turn it got hold of you
  // the spell engine's dials, as the Spells page has them, or 'any'
  school: string;
  level: string;
  damage: string;
  armed: boolean; // you've been told that the next pull of the lever throws you out
}

export interface VeinsFacts {
  arch: 'open' | 'shut';
  toll: ThingId | ''; // what the hands took
  ferry: 'unpaid' | 'paid';
  follower: 'waiting' | 'following' | 'lost' | 'back'; // the Lamplighter's shade
  talks: number; // with the Drow
  asked: boolean; // whether the Drow is waiting for an answer
  stock: ThingId[]; // what the Drow has for sale
  stocked: boolean;
  name: 'yours' | 'sold';
  shadow: 'yours' | 'sold' | 'back'; // the Drow won't buy it twice
  fruit: 'whole' | 'eaten';
  archaean: 'busy' | 'aside';
  crowd: number; // turns spent on the shore since you got there
  exposed: number; // turns spent next to the Archaean
  chat: number; // how far it's got with what it's saying
  door: boolean; // whether you've found the way behind the machine
  read: number; // lines of the tape so far
  hole: 'tight' | 'wide';
  bath: 'boiling' | 'cooled';
  scalded: boolean;
  handfuls: number; // of the dragon's gold
  cursed: boolean;
  greed: number; // how far along you are
  grue: 'asleep' | 'awake' | 'friend';
  gropes: number; // around in its nest
  stirred: number; // the turn it woke up
  // for the tape
  walked: Partial<Record<Direction, number>>;
  from: RoomId | ''; // where you were before this turn
  way: Direction | ''; // you last went
  recent: string[]; // the last few things you did
  visitor: MonsterId | ''; // the last thing to wander in, and which way you'd just gone
  visitorAfter: Direction | '';
}

export interface GearFacts {
  rope: 'coiled' | 'tied' | 'strung'; // down the crack by the stream, or across the broken bridge
  poleFeet: number;
  ateAt: number; // the turn of your last meal
  meals: number; // in a row
  spiked: RoomId | ''; // the room that's safe to rest in
}

// each area has a heading of its own, so that two of them can both have a door
export interface Facts extends CombatFacts, GearFacts {
  upperCave: UpperCaveFacts;
  oldHalls: OldHallsFacts;
  mines: MinesFacts;
  chasm: ChasmFacts;
  veins: VeinsFacts;
  looted: ThingId[]; // treasure you've already had; see treasure.ts
  darkSteps: number; // how long the grue's been following
  lightFrom: 'torch' | 'spell'; // while there's a light at all
  antimagicUntil: number; // the turn spells start working again
}

// what one delve leaves for the next
export interface Past {
  best: number; // the most gold you've got out with
  body: Body | null; // yours, until you find it
  died: boolean; // last time
  wall: string[]; // warnings scratched into the wall from past delves
  chalked: boolean; // whether you left your own chalk mark on the wall
}
export interface Body {
  room: RoomId;
  gold: number;
  things: ThingId[];
  stone: boolean;
  dragon?: boolean;
  condition?: Condition;
}
// what you've done to your things, which start out as good as new in every delve
export interface Condition {
  sword: MinesFacts['sword'];
  charges: number;
  poleFeet: number;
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
