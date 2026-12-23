// The shapes a dungeon is written in. Nothing here (or anywhere in engine/) knows about a particular room.

// every name a world uses, bundled so one type parameter carries them all; world/ids.ts fills it in.
// it has no default on purpose: leaving it out fails the build instead of quietly losing the typo checks
export interface Ids {
  room: string;
  thing: string;
  tag: string; // what a spell does: 'light', 'fire', 'unlock'
  feat: string; // something worth points
  wayOut: string; // a page of the site an exit leads to
  facts: object; // whatever else the world keeps track of; plain JSON values only, since it's saved
}

export const DIRECTIONS = ['north', 'south', 'east', 'west', 'up', 'down'] as const;
export type Direction = (typeof DIRECTIONS)[number];

// the verbs things and rooms can react to; engine/verbs says how each is typed and what it does by default
export type VerbName =
  | 'attack'
  | 'cast'
  | 'clear'
  | 'drop'
  | 'examine'
  | 'go'
  | 'help'
  | 'inventory'
  | 'jump'
  | 'leave'
  | 'light'
  | 'look'
  | 'map'
  | 'open'
  | 'prod'
  | 'restart'
  | 'roll'
  | 'save'
  | 'score'
  | 'take'
  | 'use'
  | 'wait';

export type LineKind = 'title' | 'map' | 'inventory' | 'system';

export interface Line {
  text: string;
  kind?: LineKind;
  alt?: string; // read out instead of the text, for maps
}

export interface SpellInfo {
  id: string;
  name: string;
  level: number;
  damage: string[]; // damage types, lower case
}
export type Spellbook = ReadonlyMap<string, SpellInfo>;

// a room, in your pack, or out of the game
export type Place<I extends Ids> = I['room'] | 'carried' | 'nowhere';

// everything that changes as you play. plain JSON, so saving is just writing it out
export interface State<I extends Ids> {
  version: number;
  seed: number;
  turns: number;
  room: I['room'];
  lit: boolean;
  wasLit: boolean; // whether there's been a light at all this delve
  gold: number;
  places: Partial<Record<I['thing'], Place<I>>>; // only things that have moved
  facts: I['facts'];
  feats: I['feat'][];
  seen: I['room'][]; // kept from one delve to the next
}

// what a command came to
export interface Turn<I extends Ids> {
  lines: Line[];
  cast?: string; // a spell whose effect should play on the page
  leave?: { to: I['wayOut']; done: boolean }; // done: the delve is over, rather than put down for later
  clear?: boolean;
}

// what a reply has to work with. state is this turn's own copy, so replies change it directly
export interface Ctx<I extends Ids> {
  readonly world: World<I>;
  readonly spells: Spellbook;
  readonly state: State<I>;
  readonly verb: VerbName;
  readonly direct?: I['thing'];
  readonly indirect?: I['thing']; // the pole in "prod chest with pole"
  readonly direction?: Direction;
  readonly words: string; // what was typed after the verb
  readonly repeated: boolean; // the same command as last time
  readonly spell?: SpellInfo & { tags: readonly I['tag'][] };

  say(text: string, kind?: LineKind, alt?: string): void;
  free(text: string): string; // hands the text back, and the turn costs no time
  roll(formula: string): number;
  pick<T>(options: readonly T[]): T;
  earn(feat: I['feat']): void;
  put(thing: I['thing'], place: Place<I>): void;
  placeOf(thing: I['thing']): Place<I>;
  present(): I['thing'][]; // here or carried, seen or not
  inReach(): I['thing'][]; // the same, but in the dark only what's carried
  // the thing in reach that the text means. when there isn't exactly one it says so, and a bare answer is added to 'asking'
  find(text: string, asking: string): I['thing'] | undefined;
  describe(): void; // what "look" says
  cast(spellId: string, target?: I['thing']): void;
  leave(to: I['wayOut'], done: boolean): void;
  clear(): void;
  restart(): void;
}

// text, or a function that works it out. null means "no reaction", so the next thing in line gets its chance;
// '' means it's dealt with and there's nothing more to say
export type Reply<I extends Ids> = string | ((ctx: Ctx<I>) => string | null);

export interface Hooks<I extends Ids> {
  before?: Reply<I>; // a reply here stops the command
  after?: Reply<I>; // runs once the command is done, if it took any time
}

export type Quality = 'long';

export interface Thing<I extends Ids> extends Hooks<I> {
  name: Reply<I>; // with its article: 'a well-thumbed spellbook'
  words: readonly string[]; // every word that can mean it
  look: Reply<I>;
  fixed?: boolean; // part of the room: can't be taken, and the room's own description mentions it
  loot?: (state: State<I>) => boolean; // a fixed thing that "take all" should still go for
  use?: VerbName; // what "use" does with it
  qualities?: readonly Quality[];
  on?: Partial<Record<VerbName, Reply<I>>>;
  spells?: Partial<Record<I['tag'], Reply<I>>>;
}

export interface Passage<I extends Ids> {
  to: I['room'];
  blocked: Reply<I>; // null lets you through
}
export interface WayOut<I extends Ids> {
  out: I['wayOut'];
  say: Reply<I>;
}
export type Exit<I extends Ids> = I['room'] | Passage<I> | WayOut<I>;

export interface Room<I extends Ids> extends Hooks<I> {
  name: string;
  mark: string; // its letter on the map
  at: readonly [x: number, y: number, level: number]; // y grows to the north; levels go 0, -1, -2 on the way down
  look: Reply<I>;
  exits: Partial<Record<Direction, Exit<I>>>;
  things?: readonly I['thing'][]; // what starts here
  enter?: Reply<I>;
  on?: Partial<Record<VerbName, Reply<I>>>;
  spells?: Partial<Record<I['tag'], Reply<I>>>;
}

export interface World<I extends Ids> extends Hooks<I> {
  version: number; // raise it when old saves would no longer make sense
  start: I['room'];
  facts: I['facts'];
  carried: readonly I['thing'][]; // what you set out with
  everywhere: readonly I['thing'][];
  rooms: Record<I['room'], Room<I>>;
  things: Record<I['thing'], Thing<I>>;
  dark: { look: string; thing: string };
  help: readonly string[];
  sayings: Readonly<Record<string, Reply<I>>>; // whole commands with an answer of their own
  quit: { to: I['wayOut']; say: string };
  points: Record<I['feat'], number>;
  ranks: readonly (readonly [atLeast: number, rank: string])[]; // highest first
  spells: {
    tags(spell: SpellInfo): I['tag'][]; // most telling first
    byId: Readonly<Record<string, Reply<I>>>; // asked before anything in the room
    byTag: Partial<Record<I['tag'], Reply<I>>>; // when nothing in the room reacts
    otherwise: Reply<I>;
  };
}
