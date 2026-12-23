import { exitRoom } from '../map';
import { asText } from '../replies';
import { Ctx, DIRECTIONS, Ids } from '../types';
import { Verb } from './verb';

export const THINGS = {
  look: {
    words: ['look', 'l', 'investigate'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      ctx.describe();
      return '';
    }
  },
  examine: {
    words: ['examine', 'x', 'read', 'inspect', 'check'],
    takes: 'thing',
    ask: 'Examine what?',
    free: true,
    run: ctx => {
      const { look } = ctx.world.things[ctx.direct!];
      return typeof look === 'string' ? look : look(ctx);
    }
  },
  search: {
    words: ['search', 'frisk', 'loot'],
    takes: 'thing',
    alone: true,
    blind: 'feel',
    run: ctx => (ctx.direct ? asText(ctx, ctx.world.things[ctx.direct].look) : 'You find nothing.')
  },
  feel: {
    words: ['feel', 'touch', 'grope'],
    takes: 'thing',
    alone: true,
    run: ctx => (ctx.direct ? 'It feels about the way you\'d expect.' : 'You feel around, and find nothing but rock.')
  },
  dig: {
    words: ['dig', 'mine', 'delve'],
    takes: 'thing',
    alone: true,
    guess: true,
    tool: true,
    dark: "It's too dark to see where to dig.",
    run: () => "You don't get very far."
  },
  listen: {
    words: ['listen', 'hear'],
    takes: 'thing',
    alone: true,
    run: ctx => sounds(ctx).join(' ') || 'You hear water dripping.'
  },
  take: {
    words: ['take', 'get', 'grab', 'pick', 'wield', 'equip', 'untie', 'remove', 'buy'],
    takes: 'thing',
    ask: 'Take what?',
    many: true,
    dark: 'You fumble around in the dark and find nothing.',
    run: ctx => {
      const thing = ctx.direct!;
      if (ctx.placeOf(thing) === 'carried') {
        return ctx.free('You already have that.');
      }
      if (ctx.world.things[thing].fixed) {
        return "That isn't going anywhere.";
      }
      ctx.put(thing, 'carried');
      // with several at once, say which
      return /^(all|everything)$/.test(ctx.words) ? `Taken: ${asText(ctx, ctx.world.things[thing].name)}.` : 'Taken.';
    }
  },
  // anything that doesn't say otherwise is only taken
  wear: { words: ['wear', 'don'], takes: 'thing', ask: 'Wear what?', run: () => "You can't wear that." },
  drop: {
    words: ['drop', 'discard', 'abandon'],
    takes: 'thing',
    ask: 'Drop what?',
    hands: true,
    many: true,
    run: ctx => {
      if (ctx.placeOf(ctx.direct!) !== 'carried') {
        return ctx.free("You aren't carrying that.");
      }
      ctx.put(ctx.direct!, ctx.state.room);
      return 'Dropped.';
    }
  },
  open: {
    words: ['open', 'unlock', 'pry', 'force', 'shove', 'push', 'lift', 'bend'],
    takes: 'thing',
    ask: 'Open what?',
    guess: true,
    tool: true,
    run: () => "That doesn't open."
  },
  pull: { words: ['pull', 'press', 'pump', 'yank', 'tug', 'squeeze', 'crank', 'release', 'eject', 'work', 'operate', 'stoke'], takes: 'thing', ask: 'Pull what?', guess: true, run: () => 'Nothing happens.' },
  // whatever's being turned reads for itself what to: "turn the dial to fire"
  turn: { words: ['turn', 'set', 'rotate', 'spin', 'twist'], takes: 'words', ask: 'Turn what?', run: () => "That doesn't turn." },
  light: {
    words: ['light', 'torch', 'ignite', 'burn'],
    takes: 'thing',
    ask: 'Light what?',
    guess: true,
    run: () => "That won't light."
  },
  douse: { words: ['douse', 'extinguish', 'snuff', 'quench'], takes: 'thing', ask: 'Put out what?', guess: true, run: () => "That isn't burning." },
  prod: {
    words: ['prod', 'poke', 'tap', 'probe'],
    takes: 'thing',
    ask: 'Prod what?',
    guess: true,
    tool: true,
    needs: 'long',
    lacking: 'You have nothing long enough to do that from a safe distance.',
    run: () => 'You give it a good prod. Nothing happens.'
  },
  give: {
    words: ['give', 'offer', 'feed', 'put', 'insert', 'sell'],
    takes: 'thing',
    ask: 'Give what?',
    hands: true,
    run: ctx => (ctx.indirect ? ctx.free("It isn't interested.") : ctx.ask('Give it to whom?', `give ${ctx.words} to`))
  },
  throw: {
    words: ['throw', 'toss', 'hurl', 'pour'],
    takes: 'thing',
    ask: 'Throw what?',
    hands: true,
    run: ctx => {
      if (ctx.placeOf(ctx.direct!) !== 'carried') {
        return ctx.free("You aren't carrying that.");
      }
      ctx.put(ctx.direct!, ctx.state.room);
      return 'It hits the floor. Nothing happens.';
    }
  },
  pay: { words: ['pay', 'hire', 'bribe', 'donate', 'tithe'], takes: 'thing', ask: 'Pay whom?', guess: true, run: ctx => ctx.free('It has no use for gold.') },
  play: { words: ['play', 'gamble', 'dice'], takes: 'thing', ask: 'Play what?', guess: true, run: ctx => ctx.free("That isn't a game.") },
  pray: { words: ['pray', 'kneel'], takes: 'thing', alone: true, run: () => 'You pray. Nobody answers.' },
  sing: { words: ['sing', 'hum'], takes: 'thing', alone: true, run: () => 'You sing, and it echoes a little off key.' },
  dance: { words: ['dance'], takes: 'thing', alone: true, run: () => 'You do a little dance.' },
  smell: { words: ['smell', 'sniff'], takes: 'thing', alone: true, run: ctx => (ctx.direct ? "It doesn't smell like much." : 'It smells like damp rock.') },
  hide: { words: ['hide'], takes: 'thing', alone: true, run: ctx => ctx.free("You can't find anywhere good to hide.") },
  talk: { words: ['talk', 'speak', 'ask', 'greet', 'wake'], takes: 'thing', ask: 'Talk to whom?', guess: true, run: () => "It doesn't answer." },
  pet: { words: ['pet', 'pat', 'stroke', 'scratch', 'hug', 'clean', 'wipe', 'dust'], takes: 'thing', ask: 'Pet what?', guess: true, run: () => 'Nothing happens.' },
  say: {
    words: ['say', 'answer', 'reply', 'shout', 'yell', 'whisper'],
    takes: 'words',
    ask: 'Say what?',
    run: ctx => {
      const { sayings } = ctx.world;
      return Object.hasOwn(sayings, ctx.words) ? asText(ctx, sayings[ctx.words]) : 'Your voice echoes back at you.';
    }
  },
  mend: { words: ['fix', 'mend', 'repair', 'sharpen'], takes: 'thing', ask: 'Fix what?', guess: true, run: ctx => ctx.free("You don't know how to fix that.") },
  eat: { words: ['eat', 'taste'], takes: 'thing', ask: 'Eat what?', guess: true, run: ctx => ctx.free("You aren't that hungry.") },
  drink: { words: ['drink', 'sip', 'quaff'], takes: 'thing', ask: 'Drink what?', guess: true, run: ctx => ctx.free("You can't drink that.") },
  use: { words: ['use', 'wave', 'zap', 'swing'], takes: 'thing', ask: 'Use what?', run: () => "You can't think how to use that here." },
  // things react to these as "use". it's kept apart so that showing someone a potion doesn't drink it
  apply: { words: ['apply', 'tie', 'rub', 'show'], takes: 'thing', ask: 'With what?', run: () => null }
} satisfies Record<string, Verb>;

// in here, then in the rooms next door
function sounds<I extends Ids>(ctx: Ctx<I>): string[] {
  const { things } = ctx.world;
  const exits = ctx.exits();
  const soundsIn = (room: I['room'] | undefined) =>
    (Object.keys(things) as I['thing'][])
      .filter(thing => room && ctx.placeOf(thing) === room)
      .map(thing => asText(ctx, things[thing].sound ?? ''))
      .filter(Boolean);
  const nextDoor = DIRECTIONS.flatMap(direction => {
    const exit = exits[direction];
    const where = direction === 'up' ? 'above' : direction === 'down' ? 'below' : `the ${direction}`;
    return soundsIn(exit && exitRoom(exit)).map(sound => `You hear ${sound} from ${where}.`);
  });
  return [...soundsIn(ctx.state.room).map(sound => `You hear ${sound}.`), ...nextDoor];
}
