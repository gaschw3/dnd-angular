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
  past: object; // what's kept from one delve to the next, also plain JSON
}

export const DIRECTIONS = ['north', 'south', 'east', 'west', 'up', 'down'] as const;
export type Direction = (typeof DIRECTIONS)[number];

// the verbs things and rooms can react to; engine/verbs says how each is typed and what it does by default
export type VerbName =
  | 'apply'
  | 'attack'
  | 'cast'
  | 'clear'
  | 'cross'
  | 'dance'
  | 'dig'
  | 'douse'
  | 'drink'
  | 'drop'
  | 'eat'
  | 'enter'
  | 'examine'
  | 'exits'
  | 'feel'
  | 'give'
  | 'go'
  | 'health'
  | 'help'
  | 'hide'
  | 'inventory'
  | 'journal'
  | 'jump'
  | 'leave'
  | 'light'
  | 'listen'
  | 'look'
  | 'map'
  | 'mend'
  | 'open'
  | 'pay'
  | 'pet'
  | 'play'
  | 'pray'
  | 'prod'
  | 'pull'
  | 'rest'
  | 'restart'
  | 'roll'
  | 'save'
  | 'say'
  | 'score'
  | 'search'
  | 'sing'
  | 'smell'
  | 'take'
  | 'talk'
  | 'swim'
  | 'throw'
  | 'turn'
  | 'undo'
  | 'use'
  | 'wait'
  | 'wear';

export type LineKind = 'title' | 'room' | 'map' | 'inventory' | 'help' | 'system' | 'magic' | 'danger' | 'reward';

export interface Line {
  text: string;
  kind?: LineKind;
  alt?: string; // read out instead of the text, for maps
  exits?: Direction[]; // the ways on from a room it describes
}

export interface SpellInfo {
  id: string;
  name: string;
  level: number;
  school: string; // lower case, like the damage types
  damage: string[];
  check?: 'attack' | 'save'; // what it takes to land. without one it always does
  hidden?: boolean; // castable, but not on the Spells page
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
  // these are kept from one delve to the next
  seen: I['room'][];
  earned: I['feat'][];
  waysOut: I['wayOut'][]; // the ones you've left by
  past: I['past'];
}

// what a page that lists things should show: { rarity: 'legendary' }
export type Filters = Readonly<Record<string, string>>;

// what a command came to
export interface Turn<I extends Ids> {
  lines: Line[];
  cast?: string; // a spell whose effect should play on the page
  leave?: { to: I['wayOut']; done: boolean; filters?: Filters }; // done: the delve is over, rather than put down for later
  over?: boolean; // you died, and the next delve has already begun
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
  // the same for a question. a bare answer is added to 'asking': "throw oil at"
  ask(text: string, asking: string): string;
  offer(text: string, command: string): string; // hands the text back too, and saying yes to it does the command
  roll(formula: string): number;
  pick<T>(options: readonly T[]): T;
  earn(feat: I['feat']): void;
  put(thing: I['thing'], place: Place<I>): void;
  placeOf(thing: I['thing']): Place<I>;
  exits(): Room<I>['exits']; // from this room, without the ones you haven't found
  present(): I['thing'][]; // here or carried, seen or not
  inReach(): I['thing'][]; // the same, but in the dark only what's carried
  // the thing in reach that the text means. when there isn't exactly one it says so, and a bare answer is added to 'asking'
  find(text: string, asking: string): I['thing'] | undefined;
  describe(): void; // what "look" says
  cast(spellId: string, target?: I['thing']): void;
  leave(to: I['wayOut'], done: boolean, filters?: Filters): void;
  interrupt(): void; // drops whatever else was typed on the same line, when something happens you'd want to react to
  end(): void; // the delve is over, and the next one begins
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
  called?: (state: State<I>) => readonly string[]; // more words, that only fit at times
  look: Reply<I>;
  fixed?: boolean; // part of the room: can't be taken, and the room's own description mentions it
  here?: Reply<I>; // said after the room's description, instead of "There is a rope here." null for the usual line
  sound?: Reply<I>; // what "listen" hears, in here or from the next room: 'arguing'
  inTheDark?: (state: State<I>) => boolean; // whether you can get at it without a light
  follows?: (state: State<I>) => boolean; // comes along when you leave the room
  threat?: (state: State<I>) => boolean; // the first one to go for, when a command could mean several things
  loot?: (state: State<I>) => boolean; // whether "take all" goes for it. without this, it takes whatever isn't fixed
  use?: VerbName; // what "use" does with it
  qualities?: readonly Quality[];
  needsSpells?: boolean; // looks through the spell list, so commands wait for it to load
  on?: Partial<Record<VerbName, Reply<I>>>;
  spells?: Partial<Record<I['tag'], Reply<I>>>;
}

export interface Passage<I extends Ids> {
  to: I['room'];
  called?: readonly string[]; // what else it goes by, besides the room it leads to: 'tunnel', 'stairs'
  blocked?: Reply<I>; // null lets you through, unless it has moved you itself
  hidden?: (state: State<I>) => boolean; // as good as not there, until it's found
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
  silence?: (state: State<I>) => string | undefined; // the command that pressing enter stands for, while saying nothing is an answer
  on?: Partial<Record<VerbName, Reply<I>>>;
  spells?: Partial<Record<I['tag'], Reply<I>>>;
}

// how you're doing
export interface Gauge {
  kind: 'health' | 'mana';
  text: string;
  left: number; // from 0 to 1
}

export interface Vitals {
  text: string; // all of it, for saying out loud
  gauges: Gauge[];
  tags: string[];
  full: boolean; // nothing worth showing
  low: boolean; // bad enough to stand out
}

export interface World<I extends Ids> extends Hooks<I> {
  version: number; // raise it when old saves would no longer make sense
  start: I['room'];
  facts: I['facts'];
  past: I['past'];
  begin?: (state: State<I>, world: World<I>) => void; // sets up a new delve, from what the last one left behind
  mendPast?: (past: I['past'], world: World<I>) => I['past']; // drops what a saved one has that the world no longer does
  vitals: (state: State<I>) => Vitals;
  carried: readonly I['thing'][]; // what you set out with
  everywhere: readonly I['thing'][];
  rooms: Record<I['room'], Room<I>>;
  levels: Readonly<Record<number, string>>; // what each floor is called, for the map
  things: Record<I['thing'], Thing<I>>;
  dark: { look: string; thing: string };
  help: readonly string[];
  on?: Partial<Record<VerbName, Reply<I>>>; // asked after the room, before the verb's own default
  sayings: Readonly<Record<string, Reply<I>>>; // whole commands with an answer of their own
  points: Record<I['feat'], number>;
  feats: Readonly<Record<I['feat'], string>>; // what the journal calls each one, once you've earned it
  waysOut: Readonly<Record<I['wayOut'], string>>; // what the journal calls each one, once you've found it
  ranks: readonly (readonly [atLeast: number, rank: string])[]; // highest first
  spells: {
    tags(spell: SpellInfo): I['tag'][]; // most telling first
    likeCommands: readonly string[]; // names that would otherwise read as something else: 'speak with dead'
    before?: Reply<I>; // a reply here stops the spell
    byId: Readonly<Record<string, Reply<I>>>; // asked before anything in the room
    byTag: Partial<Record<I['tag'], Reply<I>>>; // when nothing in the room reacts
    otherwise: Reply<I>;
  };
}
