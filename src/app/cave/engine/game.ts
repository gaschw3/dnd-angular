import { rollDice } from 'src/app/shared/dice/dice';
import { complete } from './completion';
import { CaveMap, drawMap, exitRoom } from './map';
import { isMoney, moneyWord, readCommand, readDirection, splitCommands } from './parser';
import { nextRandom } from './random';
import { asText } from './replies';
import { readSpell } from './spell-names';
import { exitsOf, newState, placeOf } from './state';
import { Ctx, DIRECTIONS, Direction, Ids, Line, Reply, Spellbook, State, Turn, VerbName, Vitals, World } from './types';
import { VERBS } from './verbs';
import { joinList, matchThings, mentions, split, splitList, splitPair, stripArticle, stripLead } from './words';

const SLEEP_ON = /^\S+ (?:on|onto|to|into|against|toward|towards) /;
const AGAIN = new Set(['again', 'g']);
const IT = new Set(['it', 'them', 'that']);
const ALL = new Set(['all', 'everything']);
const INSIDE = /^(in|into|inside|through|on|onto|up|down) /;
const YES = new Set(['yes', 'y', 'yeah', 'yep', 'ok', 'okay', 'sure']);
const NO = new Set(['no', 'nope']);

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
  vitals: Vitals;
}

// a whole game: commands go in, and what happened comes out. it never touches the page, network or storage;
// the component carries out whatever a Turn asks for
export class Game<I extends Ids> {
  private lastCommand = '';
  private lastThing?: I['thing'];
  private asking = ''; // the verb of a question just asked, so "take" then "rope" works
  private offered = ''; // the command that "yes" stands for, after an offer or a "Did you mean"
  private repeated = false;
  private heard = new Set<string>(); // every word the game has said this delve

  // working values for the turn in hand
  private turn: Turn<I> = { lines: [] };
  private tookTime = false;
  private interrupted = false;

  constructor(
    readonly world: World<I>,
    public state: State<I>,
    private spells: Spellbook = new Map()
  ) {}

  learn(spells: Spellbook): void {
    this.spells = spells;
  }

  // whether pressing enter with nothing typed would do anything
  takesSilence(): boolean {
    return !!this.silence();
  }

  // the spellbook is only fetched once someone reaches for it, with "cast" or by a spell's name, or has something that does
  wantsSpells(input: string): boolean {
    if (this.spells.size) {
      return false;
    }
    return this.present().some(thing => this.world.things[thing].needsSpells) || splitCommands(input).some(text => {
      if (this.world.spells.likeCommands.some(name => `${text} `.startsWith(`${name} `))) {
        return true;
      }
      const typed = readCommand(this.expand(text));
      return 'verb' in typed ? typed.verb === 'cast' || (typed.verb === 'rest' && !!typed.words) : !Object.hasOwn(this.world.sayings, text);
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
      carrying: [...carried.map(thing => this.nameOf(thing)), `${state.gold} gp`],
      vitals: world.vitals(state)
    };
  }

  // every way to finish what's been typed so far. it only ever offers things the game has mentioned
  complete(input: string): string[] {
    return complete(input, {
      spells: this.spells,
      things: (verb, isFirst) => this.namesInReach(isFirst ? verb : undefined),
      ways: () => (this.state.lit ? this.namesOfWays() : [])
    });
  }

  private namesInReach(verb?: VerbName): string[][] {
    const { everywhere, things } = this.world;
    const isCarried = (thing: I['thing']) => this.placeOf(thing) === 'carried';
    const suits = (thing: I['thing']) => (verb === 'take' ? !isCarried(thing) && this.canTake(thing) : verb && VERBS[verb].hands ? isCarried(thing) : true);
    return this.inReach().filter(thing => suits(thing) && !everywhere.includes(thing)).map(thing => {
      const name = stripArticle(this.nameOf(thing).toLowerCase()).replace(/ \(.*\)$/, '');
      const { words, called } = things[thing];
      const isKnown = (text: string) => isCarried(thing) || this.hasHeard(text);
      return [name, ...words, ...(called?.(this.state) ?? [])].filter(text => isKnown(text) && this.matches(text).includes(thing));
    }).filter(names => names.length);
  }

  private namesOfWays(): string[] {
    const { state, world } = this;
    const exits = exitsOf(world, state, state.room);
    const names = Object.values(exits).flatMap(exit => {
      const to = exitRoom(exit);
      const called = typeof exit === 'object' && 'called' in exit ? exit.called ?? [] : [];
      return [...called.filter(word => this.hasHeard(word)), ...(to !== undefined && state.seen.includes(to) ? [world.rooms[to].name.toLowerCase()] : [])];
    });
    return [...Object.keys(exits), ...names];
  }

  private hasHeard(text: string): boolean {
    return split(text).every(word => this.heard.has(word));
  }

  // the room as you'd see it now, for coming back to. it isn't a command, so nothing changes
  recap(): Line[] {
    this.turn = { lines: [] };
    this.describe(this.context({ verb: 'look', words: '' }));
    return this.turn.lines;
  }

  play(input: string): Turn<I> {
    this.turn = { lines: [] };
    this.interrupted = false;
    const before = this.state;
    // work on a copy, so a turn that goes wrong leaves the game as it was
    this.state = structuredClone(before);
    const typed = splitCommands(input);
    try {
      const silence = this.silence();
      for (const text of !typed.length && silence ? [silence] : typed) {
        this.command(this.expand(text));
        if (this.halted()) {
          break;
        }
      }
    } catch (error) {
      this.state = before;
      throw error;
    }
    if (this.turn.over || this.turn.leave?.done) {
      this.state = newState(this.world, this.state.seed, this.state);
      this.heard.clear();
    }
    return this.turn;
  }

  private silence(): string | undefined {
    return this.world.rooms[this.state.room].silence?.(this.state);
  }

  private halted(): boolean {
    return this.interrupted || !!this.turn.over || !!this.turn.leave;
  }

  private expand(typed: string): string {
    if (AGAIN.has(typed) && this.lastCommand) {
      return this.lastCommand;
    }
    const text = typed.replace(/ again$/, ''); // "pull again" is only pulling
    if (this.offered && YES.has(text)) {
      return this.offered;
    }
    return this.asking && this.isAnswer(text) && !Object.hasOwn(this.world.sayings, text) ? `${this.asking} ${stripLead(text)}` : text;
  }

  // a bare answer to "Take what?". a few names are also verbs that want something after them, like the torch
  private isAnswer(text: string): boolean {
    const typed = readCommand(text);
    return 'unknown' in typed || (this.asking !== 'go' && (VERBS[typed.verb].takes === 'thing' || typed.verb === 'journal') && !!this.matches(text).length);
  }

  private command(text: string): void {
    this.repeated = text === this.lastCommand;
    this.lastCommand = text;
    this.asking = '';
    const { offered } = this;
    this.offered = '';
    if (offered && NO.has(text)) {
      return this.say('Fair enough.');
    }

    if (Object.hasOwn(this.world.sayings, text)) {
      this.answer(this.context({ verb: 'help', words: text }), this.world.sayings[text]);
      return;
    }
    if (this.world.spells.likeCommands.some(name => text === name || this.isAttackWith(name, text))) {
      return this.perform({ verb: 'cast', words: text });
    }
    const typed = readCommand(text, this.climbing(), words => (this.canEnter(words) ? 'thing' : this.ways(words).length ? 'way' : undefined));
    // "sleep goblin" is the spell, and "sleep on the floor" isn't
    if ('verb' in typed && typed.verb === 'rest' && this.matches(readSpell(text, this.spells)?.aim ?? '').length && !SLEEP_ON.test(text)) {
      return this.perform({ verb: 'cast', words: text });
    }
    if ('unknown' in typed) {
      // a spell's name is as good as casting it, whether or not it says what at
      if (readSpell(text, this.spells)) {
        return this.perform({ verb: 'cast', words: text });
      }
      const { unknown, suggestion } = typed;
      if (suggestion) {
        this.offered = text.replace(/^\S+/, suggestion);
      }
      return this.say(`I don't know how to "${unknown}".${suggestion ? ` Did you mean "${suggestion}"?` : ''}`, 'system');
    }
    for (const action of this.resolve(typed.verb, typed.words)) {
      this.perform(action);
      if (this.halted()) {
        break;
      }
    }
  }

  // "force push goblin", but not "speak with dead king", who can be talked to without magic
  private isAttackWith(name: string, text: string): boolean {
    return text.startsWith(`${name} `) && !!this.spells.get(readSpell(name, this.spells)?.id ?? '')?.damage.length;
  }

  // up if there's a way up, or else down: the rope in the crack only goes one way
  private climbing(): Direction {
    const { up, down } = exitsOf(this.world, this.state, this.state.room);
    return down && !up ? 'down' : 'up';
  }

  private canEnter(words: string): boolean {
    return this.matches(words).some(thing => this.world.things[thing].on?.enter);
  }

  // works out what the words refer to; when that fails it says why, and there's nothing to do
  private resolve(name: VerbName, words: string): Action<I>[] {
    const verb = VERBS[name];
    if (name === 'leave') {
      return this.leaving(words);
    }
    if (verb.takes === 'nothing') {
      return [{ verb: name, words }];
    }
    if (verb.takes === 'words') {
      return words || !verb.ask ? [{ verb: name, words }] : this.refuse(verb.ask, verb.words[0]);
    }
    if (verb.takes === 'direction') {
      const exits = exitsOf(this.world, this.state, this.state.room);
      const direction = words.split(' ').map(readDirection).find(Boolean);
      const ways = direction ? [direction] : this.ways(words);
      // "go through the tunnel", or "go down the well". "go to the cart" is only walking up to it
      if (!(ways.length && exits[ways[0]]) && INSIDE.test(words) && this.canEnter(stripLead(words))) {
        return this.resolve('enter', stripLead(words));
      }
      return ways.length ? this.head(words, ways) : this.whichWay(Object.keys(exits));
    }

    if (verb.many && ALL.has(words)) {
      return this.everything(name).map(direct => ({ verb: name, words, direct }));
    }
    if (verb.blind && !this.state.lit) {
      return this.resolve(verb.blind, words);
    }
    if (verb.alone && (!words || !this.matches(words).length)) {
      return verb.dark && !this.state.lit ? this.refuse(verb.dark) : [{ verb: name, words }];
    }
    const parts = verb.many ? splitList(words) : [words];
    if (parts.length > 1) {
      return parts.flatMap(part => this.resolve(name, part));
    }

    if ((name === 'enter' || name === 'cross') && !this.matches(words).some(thing => this.world.things[thing].on?.[name])) {
      const ways = this.ways(words);
      // you'd cross a bridge or a chasm on the level
      const level = ways.filter(way => way !== 'up' && way !== 'down');
      if (ways.length) {
        return this.head(words, name === 'cross' && level.length ? level : ways);
      }
    }

    const [first, second] = this.pair(name, words);
    const direct = first ? this.identify(first, verb.words[0], verb.dark, name) : this.guess(name);
    if (!direct) {
      return first ? [] : this.refuse(verb.ask ?? '', verb.words[0]);
    }
    if (name === 'wear' && !this.world.things[direct].on?.wear) {
      return this.resolve('take', words);
    }
    const indirect = second ? this.identify(second, [verb.words[0], first, 'with'].filter(Boolean).join(' ')) : undefined;
    if (second && !indirect) {
      return [];
    }
    this.lastThing = direct;
    if (name === 'use' || name === 'apply') {
      return this.use(name, direct, indirect, words);
    }
    return this.equip({ verb: name, words, direct, indirect });
  }

  // the ways on that a phrase fits: "the forge" when that's next door, "tunnel", or "the west tunnel" when there are two
  private ways(words: string): Direction[] {
    const exits = exitsOf(this.world, this.state, this.state.room);
    const typed = stripLead(words).split(' ');
    const named = typed.filter(word => !readDirection(word)).join(' ');
    const fits = DIRECTIONS.filter(direction => {
      const exit = exits[direction];
      const room = exit && exitRoom(exit);
      const called = typeof exit === 'object' && 'called' in exit ? exit.called ?? [] : [];
      return room && mentions([this.world.rooms[room].name, ...called].join(' '), named);
    });
    const pointed = fits.filter(direction => typed.some(word => readDirection(word) === direction));
    return pointed.length ? pointed : fits;
  }

  private head(words: string, ways: Direction[]): Action<I>[] {
    return ways.length > 1 ? this.whichWay(ways) : [{ verb: 'go', words, direction: ways[0] }];
  }

  private whichWay(ways: string[]): Action<I>[] {
    return this.refuse(`Which way? (${ways.join(', ')})`, 'go');
  }

  // "attack with sword" leaves the target out, but in "talk with the goblin" the goblin is the target
  private pair(name: VerbName, words: string): [first: string, second: string] {
    // the whole phrase first, for names with an "in" or "on" of their own
    if (this.matches(words).length) {
      return [words, ''];
    }
    // "feed the rat some rations" has them the other way around
    const typed = name === 'give' ? words.split(' ') : [];
    for (let at = 1; at < typed.length; at++) {
      const [to, what] = [typed.slice(0, at).join(' '), stripArticle(typed.slice(at).join(' '))];
      if (this.matches(to).length && this.matches(what).length) {
        return [what, to];
      }
    }
    const [first, second] = splitPair(` ${words}`);
    const isTool = this.matches(second).some(thing => !this.world.things[thing].fixed);
    return first.trim() || isTool ? [first.trim(), second] : [second, ''];
  }

  // "leave the rope" is dropping it. anything else is walking out, which only needs a direction if there's a choice
  private leaving(words: string): Action<I>[] {
    const { state, world } = this;
    const isHeld = (part: string) => this.matches(part).some(thing => this.placeOf(thing) === 'carried');
    if (words && isMoney(words)) {
      const gold = moneyWord(words);
      const canDrop = this.matches(gold).some(thing => world.things[thing].on?.drop);
      return canDrop && !this.guess('pay') ? this.resolve('drop', gold) : this.resolve('pay', '');
    }
    if (ALL.has(words) || splitList(words).some(isHeld)) {
      return this.resolve('drop', words);
    }
    const [only, ...others] = Object.entries(exitsOf(world, state, state.room));
    const isThisRoom = !words || mentions(world.rooms[state.room].name, words);
    // never out of the cave altogether, though
    const isOnlyWay = only && !others.length && exitRoom(only[1]);
    return this.resolve('go', isThisRoom ? (isOnlyWay ? only[0] : '') : words);
  }

  // "use pole on chest" is "prod chest with pole"; the thing knows what it's for
  private use(name: 'use' | 'apply', tool: I['thing'], target: I['thing'] | undefined, words: string): Action<I>[] {
    const { things } = this.world;
    // "rub the letters with chalk" is using the chalk
    if (target && things[tool].fixed && !things[target].fixed) {
      [tool, target] = [target, tool];
    }
    if (this.outOfHand(tool)) {
      return this.refuse("You aren't carrying that.");
    }
    const verb = name === 'use' ? things[tool].use : undefined;
    if (!verb) {
      return [{ verb: 'use', words, direct: tool, indirect: target }];
    }
    if (VERBS[verb].hands || !(target || VERBS[verb].tool)) {
      return [{ verb, words, direct: tool, indirect: target }];
    }
    const direct = target ?? this.guess(verb, false);
    return direct ? this.equip({ verb, words, direct, indirect: tool }) : this.refuse('Use it on what?', `use ${words} on`);
  }

  // lying around, when it would have to be in your hand
  private outOfHand(thing: I['thing']): boolean {
    return !this.world.things[thing].fixed && this.placeOf(thing) !== 'carried';
  }

  // some verbs need the right tool: the one named, or else any that's carried
  private equip(action: Action<I>): Action<I>[] {
    const { tool: held, needs, lacking = '' } = VERBS[action.verb];
    if (held && action.indirect && this.outOfHand(action.indirect)) {
      return this.refuse("You aren't carrying that.");
    }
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
    const reach = this.inReach();
    if (IT.has(words) && this.lastThing && reach.includes(this.lastThing)) {
      return [this.lastThing];
    }
    return matchThings(words, reach, thing => {
      const { words, called } = this.world.things[thing];
      return { name: this.nameOf(thing), words: [...words, ...(called?.(this.state) ?? [])] };
    });
  }

  // when a word could mean several things, one you can take beats the ones that are part of the room
  private likeliest(matches: I['thing'][], name?: VerbName): I['thing'][] {
    const { things } = this.world;
    // you can only drop or throw what you have
    const yours = name && VERBS[name].hands ? matches.filter(thing => this.placeOf(thing) === 'carried' || things[thing].on?.[name]) : [];
    if (yours.length) {
      return yours;
    }
    const loose = matches.filter(thing => this.canTake(thing));
    return loose.length === 1 ? loose : matches;
  }

  private canTake(thing: I['thing']): boolean {
    const { loot, fixed } = this.world.things[thing];
    return loot?.(this.state) ?? !fixed;
  }

  // whether "look" mentions it, though it's not a thing of its own: the stairs, a shelf
  private isScenery(words: string): boolean {
    const { rooms, things } = this.world;
    const { room } = this.state;
    const ctx = this.context({ verb: 'look', words: '' });
    const here = this.present().filter(thing => this.placeOf(thing) === room);
    return mentions([rooms[room].look, ...here.map(thing => things[thing].here ?? '')].map(reply => asText(ctx, reply)).join(' '), words);
  }

  private identify(words: string, asking: string, dark = this.world.dark.thing, name?: VerbName): I['thing'] | undefined {
    const matches = this.likeliest(this.matches(words), name);
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length) {
      const names = matches.map(thing => `the ${stripArticle(this.nameOf(thing))}`);
      this.refuse(`Which do you mean, ${names.slice(0, -1).join(', ')} or ${names.at(-1)}?`, asking);
    } else if (this.state.lit) {
      this.say(this.isScenery(words) ? `There's nothing special about the ${words}.` : `You see no ${words} here.`, 'system');
    } else {
      this.say(dark);
    }
    return undefined;
  }

  // the only thing that has an answer to this verb, looking around the room before looking in your pack.
  // if there are several, one that's out to get you
  private guess(name: VerbName, inPack = true): I['thing'] | undefined {
    if (!VERBS[name].guess) {
      return undefined;
    }
    const { everywhere, things } = this.world;
    const isAbout = (thing: I['thing']) => !everywhere.includes(thing) || this.placeOf(thing) === this.state.room;
    const reacting = this.inReach().filter(thing => things[thing].on?.[name] && isAbout(thing));
    const here = reacting.filter(thing => this.placeOf(thing) !== 'carried');
    const candidates = here.length || !inPack ? here : reacting;
    return candidates.length === 1 ? candidates[0] : candidates.find(thing => things[thing].threat?.(this.state));
  }

  private everything(name: VerbName): I['thing'][] {
    const carried = (thing: I['thing']) => this.placeOf(thing) === 'carried';
    // "drop all" leaves out what you can't do without
    const wanted = this.inReach().filter(thing => (name === 'drop' ? carried(thing) && !this.world.carried.includes(thing) : !carried(thing) && this.canTake(thing)));
    if (!wanted.length) {
      this.say(this.state.lit ? `There's nothing here to ${name}.` : VERBS[name].dark ?? this.world.dark.thing);
    }
    return wanted;
  }

  private perform(action: Action<I>): void {
    const { state, world } = this;
    const from = state.room;
    const room = world.rooms[from];
    const ctx = this.context(action);
    const feats = new Set(state.feats);
    this.tookTime = !VERBS[action.verb].free;
    if (this.tookTime) {
      state.turns++;
    }

    const here = this.present().map(thing => world.things[thing]);
    const stopped = this.firstAnswer(ctx, [world.before, ...here.map(thing => thing.before), room.before]);
    if (!stopped) {
      const reactions = [action.direct, action.indirect].map(thing => thing && world.things[thing].on?.[action.verb]);
      this.firstAnswer(ctx, [...reactions, room.on?.[action.verb], world.on?.[action.verb], ctx => VERBS[action.verb].run(ctx)]);
    }

    if (state.room !== from && !this.turn.leave && !this.turn.over) {
      const company = (Object.keys(world.things) as I['thing'][]).filter(thing => this.placeOf(thing) === from && world.things[thing].follows?.(state));
      company.forEach(thing => ctx.put(thing, state.room));
      this.answer(ctx, world.rooms[state.room].enter);
      this.describe(ctx);
    }
    if (this.tookTime && !this.turn.leave) {
      const now = this.present().map(thing => world.things[thing]);
      [...now, world.rooms[state.room], world].forEach(hooks => !this.turn.over && this.answer(ctx, hooks.after));
    }
    if (state.lit) {
      state.wasLit = true;
      if (!state.seen.includes(state.room)) {
        state.seen.push(state.room);
      }
    }
    const points = state.feats.reduce((sum, feat) => sum + (feats.has(feat) ? 0 : world.points[feat]), 0);
    // the end of a delve counts them all up anyway
    if (points && !this.turn.over && !this.turn.leave?.done) {
      this.say(`[Your score just went up by ${points} points.]`, 'reward');
    }
  }

  private castSpell(ctx: Ctx<I>, id: string, target?: I['thing']): void {
    const info = this.spells.get(id);
    if (!info) {
      return;
    }
    const { spells, rooms, things } = this.world;
    const tags = spells.tags(info);
    const casting: Ctx<I> = {
      ...ctx,
      direct: target,
      spell: { ...info, tags },
      cast: (id, target) => this.castSpell(casting, id, target)
    };
    // a spell cast by another one has already been paid for
    if (!ctx.spell && this.answer(casting, spells.before)) {
      return;
    }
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
    // if it killed you, the rest is about how the delve went
    if (!this.turn.over) {
      this.turn.lines.slice(saidBefore).forEach(line => (line.kind ??= 'magic'));
    }
  }

  private describe(ctx: Ctx<I>): void {
    const { state, world } = this;
    if (!state.lit) {
      return this.say(world.dark.look);
    }
    const room = world.rooms[state.room];
    this.say(room.name, 'title');
    this.answer(ctx, room.look, 'room');
    const here = this.present().filter(thing => this.placeOf(thing) === state.room);
    const isDescribed = (thing: I['thing']) => this.answer(ctx, world.things[thing].here, world.things[thing].threat?.(state) ? 'danger' : 'room');
    const loose = here.filter(thing => !isDescribed(thing) && !world.things[thing].fixed).map(thing => this.nameOf(thing));
    if (loose.length) {
      this.say(loose.length === 1 ? `There is ${loose[0]} here.` : `You see ${joinList(loose)} here.`, 'room');
    }
  }

  private firstAnswer(ctx: Ctx<I>, replies: readonly (Reply<I> | undefined)[]): boolean {
    // nothing answers once you're dead
    return replies.some(reply => this.turn.over || this.answer(ctx, reply));
  }

  // whether there was a reaction; see Reply for what counts as one
  private answer(ctx: Ctx<I>, reply: Reply<I> | undefined, kind?: Line['kind']): boolean {
    if (reply === undefined) {
      return false;
    }
    const { gold } = this.state;
    const text = typeof reply === 'string' ? reply : reply(ctx);
    if (text) {
      this.say(text, this.state.gold > gold ? 'reward' : kind);
    }
    return text !== null;
  }

  private say(text: string, kind?: Line['kind'], alt?: string): void {
    split(text).forEach(word => this.heard.add(word));
    const exits = kind === 'room' ? (Object.keys(exitsOf(this.world, this.state, this.state.room)) as Direction[]) : undefined;
    this.turn.lines.push({ text, ...(kind && { kind }), ...(alt && { alt }), ...(exits && { exits }) });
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
    const { state, world } = this;
    return this.present().filter(thing => state.lit || this.placeOf(thing) === 'carried' || world.things[thing].inTheDark?.(state));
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
      ask: (text, asking) => {
        this.asking = asking;
        return ctx.free(text);
      },
      offer: (text, command) => {
        this.offered = command;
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
        if (!state.earned.includes(feat)) {
          state.earned.push(feat);
        }
      },
      put: (thing, place) => {
        state.places[thing] = place;
      },
      placeOf: thing => this.placeOf(thing),
      exits: () => exitsOf(world, state, state.room),
      present: () => this.present(),
      inReach: () => this.inReach(),
      find: (text, asking) => this.identify(text, asking),
      describe: () => this.describe(ctx),
      cast: (id, target) => this.castSpell(ctx, id, target),
      leave: (to, done, filters) => {
        this.turn.leave = { to, done, ...(filters && { filters }) };
        if (done && !state.waysOut.includes(to)) {
          state.waysOut.push(to);
        }
      },
      interrupt: () => {
        this.interrupted = true;
      },
      end: () => {
        this.turn.over = true;
      },
      clear: () => {
        this.turn.clear = true;
        this.turn.lines = [];
      },
      restart: () => {
        Object.assign(state, newState(world, state.seed, state));
        this.heard.clear();
      }
    };
    return ctx;
  }
}
