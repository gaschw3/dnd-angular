import { rollDice } from 'src/app/shared/dice/dice';
import { slugify } from 'src/app/shared/helpers/text';
import { CaveMap, drawMap } from './map';
import { readCommand, readDirection, splitCommands } from './parser';
import { nextRandom } from './random';
import { asText } from './replies';
import { newState, placeOf } from './state';
import { Ctx, Direction, Ids, Line, Reply, Spellbook, State, Turn, VerbName, World } from './types';
import { VERBS } from './verbs';
import { matchThings, splitList, splitPair, stripArticle } from './words';

const AGAIN = new Set(['again', 'g']);
const IT = new Set(['it', 'them', 'that']);
const ALL = new Set(['all', 'everything']);

// one thing to do, with every word worked out
interface Action<I extends Ids> {
  verb: VerbName;
  words: string;
  direct?: I['thing'];
  indirect?: I['thing'];
  direction?: Direction;
}

export interface View {
  lit: boolean;
  wasLit: boolean;
  room: string; // empty in the dark
  map?: CaveMap;
  carrying: string[];
}

// a whole game: commands go in, and what happened comes out. it never touches the page, network or storage;
// the component carries out whatever a Turn asks for
export class Game<I extends Ids> {
  private lastCommand = '';
  private lastThing?: I['thing'];
  private asking = ''; // the verb of a question just asked, so "take" then "rope" works
  private repeated = false;

  // working values for the turn in hand
  private turn: Turn<I> = { lines: [] };
  private tookTime = false;

  constructor(
    readonly world: World<I>,
    public state: State<I>,
    private spells: Spellbook = new Map()
  ) {}

  learn(spells: Spellbook): void {
    this.spells = spells;
  }

  // the spellbook is only fetched once someone reaches for it, with "cast" or by a spell's name
  wantsSpells(input: string): boolean {
    return !this.spells.size && splitCommands(input).some(text => {
      const typed = readCommand(this.expand(text));
      return 'verb' in typed ? typed.verb === 'cast' : !Object.hasOwn(this.world.sayings, text);
    });
  }

  // what the terminal shows beside the log
  view(): View {
    const { state, world } = this;
    const carried = this.present().filter(thing => this.placeOf(thing) === 'carried');
    return {
      lit: state.lit,
      wasLit: state.wasLit,
      room: state.lit ? world.rooms[state.room].name : '',
      map: state.lit ? drawMap(world, state) : undefined,
      carrying: [...carried.map(thing => this.nameOf(thing)), `${state.gold} gp`]
    };
  }

  play(input: string): Turn<I> {
    this.turn = { lines: [] };
    const before = this.state;
    // work on a copy, so a turn that goes wrong leaves the game as it was
    this.state = structuredClone(before);
    try {
      for (const text of splitCommands(input)) {
        this.command(this.expand(text));
        if (this.turn.leave) {
          break;
        }
      }
    } catch (error) {
      this.state = before;
      throw error;
    }
    if (this.turn.leave?.done) {
      this.state = newState(this.world, this.state.seed, this.state.seen);
    }
    return this.turn;
  }

  private expand(text: string): string {
    if (AGAIN.has(text) && this.lastCommand) {
      return this.lastCommand;
    }
    // a bare answer to "Take what?"
    return this.asking && 'unknown' in readCommand(text) && !Object.hasOwn(this.world.sayings, text) ? `${this.asking} ${text}` : text;
  }

  private command(text: string): void {
    this.repeated = text === this.lastCommand;
    this.lastCommand = text;
    this.asking = '';

    if (Object.hasOwn(this.world.sayings, text)) {
      this.answer(this.context({ verb: 'help', words: text }), this.world.sayings[text]);
      return;
    }
    const typed = readCommand(text);
    if ('unknown' in typed) {
      // a spell's name on its own is as good as casting it
      if (this.spells.has(slugify(text))) {
        return this.perform({ verb: 'cast', words: text });
      }
      const hint = typed.suggestion ? ` Did you mean "${typed.suggestion}"?` : '';
      return this.say(`I don't know how to "${typed.unknown}".${hint}`);
    }
    this.resolve(typed.verb, typed.words).forEach(action => this.perform(action));
  }

  // works out what the words refer to; when that fails it says why, and there's nothing to do
  private resolve(name: VerbName, words: string): Action<I>[] {
    const verb = VERBS[name];
    if (verb.takes === 'nothing') {
      return [{ verb: name, words }];
    }
    if (verb.takes === 'words') {
      return words || !verb.ask ? [{ verb: name, words }] : this.refuse(verb.ask, verb.words[0]);
    }
    if (verb.takes === 'direction') {
      if (!words) {
        return this.refuse(`Which way? (${Object.keys(this.world.rooms[this.state.room].exits).join(', ')})`, verb.words[0]);
      }
      return [{ verb: name, words, direction: readDirection(words) }];
    }

    if (verb.many && ALL.has(words)) {
      return this.everything(name).map(direct => ({ verb: name, words, direct }));
    }
    const parts = verb.many ? splitList(words) : [words];
    if (parts.length > 1) {
      return parts.flatMap(part => this.resolve(name, part));
    }

    // the whole phrase first, for names with an "in" or "on" of their own
    const [first, second] = this.matches(words).length ? [words, ''] : splitPair(words);
    const direct = first ? this.identify(first, verb.words[0], verb.dark) : this.guess(name);
    if (!direct) {
      return first ? [] : this.refuse(verb.ask ?? '', verb.words[0]);
    }
    const indirect = second ? this.identify(second, `${verb.words[0]} ${first} with`) : undefined;
    if (second && !indirect) {
      return [];
    }
    this.lastThing = direct;
    if (name === 'use') {
      return this.use(direct, indirect, words);
    }
    return this.equip({ verb: name, words, direct, indirect });
  }

  // "use pole on chest" is "prod chest with pole"; the thing knows what it's for
  private use(tool: I['thing'], target: I['thing'] | undefined, words: string): Action<I>[] {
    const verb = this.world.things[tool].use;
    if (!verb) {
      return [{ verb: 'use', words, direct: tool, indirect: target }];
    }
    if (target) {
      return this.equip({ verb, words, direct: target, indirect: tool });
    }
    return VERBS[verb].needs ? this.refuse('Use it on what?', `use ${words} on`) : [{ verb, words, direct: tool }];
  }

  // some verbs need the right tool: the one named, or else any that's carried
  private equip(action: Action<I>): Action<I>[] {
    const { needs, lacking = '' } = VERBS[action.verb];
    if (!needs) {
      return [action];
    }
    const suits = (thing: I['thing']) => this.placeOf(thing) === 'carried' && !!this.world.things[thing].qualities?.includes(needs);
    const tool = action.indirect ?? this.present().find(suits);
    return tool && suits(tool) ? [{ ...action, indirect: tool }] : this.refuse(lacking);
  }

  private refuse(text: string, asking = ''): Action<I>[] {
    this.asking = asking;
    this.say(text);
    return [];
  }

  private matches(words: string): I['thing'][] {
    return matchThings(words, this.inReach(), thing => ({ name: this.nameOf(thing), words: this.world.things[thing].words }));
  }

  private identify(words: string, asking: string, dark = this.world.dark.thing): I['thing'] | undefined {
    const reach = this.inReach();
    if (IT.has(words) && this.lastThing && reach.includes(this.lastThing)) {
      return this.lastThing;
    }
    const matches = this.matches(words);
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length) {
      const names = matches.map(thing => `the ${stripArticle(this.nameOf(thing))}`);
      this.refuse(`Which do you mean, ${names.slice(0, -1).join(', ')} or ${names.at(-1)}?`, asking);
    } else {
      this.say(this.state.lit ? `You see no ${words} here.` : dark);
    }
    return undefined;
  }

  // the only thing that has an answer to this verb, looking around the room before looking in your pack
  private guess(name: VerbName): I['thing'] | undefined {
    if (!VERBS[name].guess) {
      return undefined;
    }
    const reacting = this.inReach().filter(thing => this.world.things[thing].on?.[name]);
    const here = reacting.filter(thing => this.placeOf(thing) !== 'carried');
    const candidates = here.length ? here : reacting;
    return candidates.length === 1 ? candidates[0] : undefined;
  }

  private everything(name: VerbName): I['thing'][] {
    const { things } = this.world;
    const carried = (thing: I['thing']) => this.placeOf(thing) === 'carried';
    const wanted = this.inReach().filter(thing =>
      name === 'drop' ? carried(thing) : !carried(thing) && (things[thing].fixed ? !!things[thing].loot?.(this.state) : true)
    );
    if (!wanted.length) {
      this.say(this.state.lit ? `There's nothing here to ${name}.` : VERBS[name].dark ?? this.world.dark.thing);
    }
    return wanted;
  }

  private perform(action: Action<I>): void {
    const { state, world } = this;
    const room = world.rooms[state.room];
    const ctx = this.context(action);
    this.tookTime = !VERBS[action.verb].free;
    if (this.tookTime) {
      state.turns++;
    }

    const here = this.present().map(thing => world.things[thing]);
    const stopped = this.firstAnswer(ctx, [world.before, ...here.map(thing => thing.before), room.before]);
    if (!stopped) {
      const reactions = [action.direct, action.indirect].map(thing => thing && world.things[thing].on?.[action.verb]);
      this.firstAnswer(ctx, [...reactions, room.on?.[action.verb], ctx => VERBS[action.verb].run(ctx)]);
    }

    if (world.rooms[state.room] !== room && !this.turn.leave) {
      const entered = world.rooms[state.room];
      this.answer(ctx, entered.enter);
      this.describe(ctx);
    }
    if (this.tookTime) {
      const now = this.present().map(thing => world.things[thing]);
      [...now, world.rooms[state.room], world].forEach(hooks => this.answer(ctx, hooks.after));
    }
    if (state.lit) {
      state.wasLit = true;
      if (!state.seen.includes(state.room)) {
        state.seen.push(state.room);
      }
    }
  }

  private castSpell(ctx: Ctx<I>, id: string, target?: I['thing']): void {
    const info = this.spells.get(id);
    if (!info) {
      return;
    }
    const { spells, rooms, things } = this.world;
    const tags = spells.tags(info);
    const casting: Ctx<I> = { ...ctx, direct: target, spell: { ...info, tags } };
    const reactionOf = (from: { spells?: Partial<Record<I['tag'], Reply<I>>> }) => tags.map(tag => from.spells?.[tag]);
    this.turn.cast = id;
    this.lastThing = target ?? this.lastThing;

    const saidBefore = this.turn.lines.length;
    const reacting = target ? [target] : this.present();
    const answered = this.firstAnswer(casting, [
      spells.byId[id],
      ...reacting.flatMap(thing => reactionOf(things[thing])),
      ...reactionOf(rooms[this.state.room])
    ]);
    // a reply can speak up and still leave room for others, so only fall back when there's been nothing at all
    if (!answered && this.turn.lines.length === saidBefore) {
      this.firstAnswer(casting, [...tags.map(tag => spells.byTag[tag]), spells.otherwise]);
    }
  }

  private describe(ctx: Ctx<I>): void {
    const { state, world } = this;
    if (!state.lit) {
      return this.say(world.dark.look);
    }
    const room = world.rooms[state.room];
    this.say(room.name, 'title');
    this.answer(ctx, room.look);
    this.present()
      .filter(thing => this.placeOf(thing) === state.room && !world.things[thing].fixed)
      .forEach(thing => this.say(`There is ${this.nameOf(thing)} here.`));
  }

  private firstAnswer(ctx: Ctx<I>, replies: readonly (Reply<I> | undefined)[]): boolean {
    return replies.some(reply => this.answer(ctx, reply));
  }

  // whether there was a reaction; see Reply for what counts as one
  private answer(ctx: Ctx<I>, reply: Reply<I> | undefined): boolean {
    if (reply === undefined) {
      return false;
    }
    const text = typeof reply === 'string' ? reply : reply(ctx);
    if (text) {
      this.say(text);
    }
    return text !== null;
  }

  private say(text: string, kind?: Line['kind'], alt?: string): void {
    this.turn.lines.push({ text, ...(kind && { kind }), ...(alt && { alt }) });
  }

  private nameOf(thing: I['thing']): string {
    return asText(this.context({ verb: 'look', words: '' }), this.world.things[thing].name);
  }

  private placeOf(thing: I['thing']) {
    return placeOf(this.world, this.state, thing);
  }

  private present(): I['thing'][] {
    const { everywhere, things } = this.world;
    return (Object.keys(things) as I['thing'][]).filter(
      thing => everywhere.includes(thing) || [this.state.room, 'carried'].includes(this.placeOf(thing))
    );
  }

  private inReach(): I['thing'][] {
    return this.state.lit ? this.present() : this.present().filter(thing => this.placeOf(thing) === 'carried');
  }

  private context(action: Action<I>): Ctx<I> {
    const { state, world, spells, repeated } = this;
    const ctx: Ctx<I> = {
      ...action,
      state,
      world,
      spells,
      repeated,
      say: (text, kind, alt) => this.say(text, kind, alt),
      free: text => {
        if (this.tookTime) {
          this.tookTime = false;
          state.turns--;
        }
        return text;
      },
      roll: formula => {
        const result = rollDice(formula, 'normal', undefined, () => nextRandom(state));
        if (!result) {
          throw new Error(`Bad dice formula: ${formula}`);
        }
        return result.total;
      },
      pick: options => options[Math.floor(nextRandom(state) * options.length)],
      earn: feat => {
        if (!state.feats.includes(feat)) {
          state.feats.push(feat);
        }
      },
      put: (thing, place) => {
        state.places[thing] = place;
      },
      placeOf: thing => this.placeOf(thing),
      present: () => this.present(),
      inReach: () => this.inReach(),
      find: (text, asking) => this.identify(text, asking),
      describe: () => this.describe(ctx),
      cast: (id, target) => this.castSpell(ctx, id, target),
      leave: (to, done) => {
        this.turn.leave = { to, done };
      },
      clear: () => {
        this.turn.clear = true;
        this.turn.lines = [];
      },
      restart: () => {
        Object.assign(state, newState(world, state.seed, state.seen));
      }
    };
    return ctx;
  }
}
