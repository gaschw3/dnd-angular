import { exitRoom } from '../map';
import { asText } from '../replies';
import { Ctx, DIRECTIONS, Ids } from '../types';
import { Verb } from './verb';

export const THINGS = {
  look: {
    words: ['look', 'l'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      ctx.describe();
      return '';
    }
  },
  examine: {
    words: ['examine', 'x', 'read', 'inspect'],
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
    dark: "It's too dark to search for anything.",
    run: ctx => (ctx.direct ? asText(ctx, ctx.world.things[ctx.direct].look) : 'You find nothing.')
  },
  listen: {
    words: ['listen', 'hear'],
    takes: 'thing',
    alone: true,
    run: ctx => sounds(ctx).join(' ') || 'You hear water dripping.'
  },
  take: {
    words: ['take', 'get', 'grab', 'pick', 'wield', 'equip', 'untie'],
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
  drop: {
    words: ['drop', 'discard'],
    takes: 'thing',
    ask: 'Drop what?',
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
    words: ['open', 'unlock', 'pry', 'force', 'shove', 'push'],
    takes: 'thing',
    ask: 'Open what?',
    guess: true,
    tool: true,
    run: () => "That doesn't open."
  },
  light: {
    words: ['light', 'torch', 'ignite', 'burn'],
    takes: 'thing',
    ask: 'Light what?',
    guess: true,
    run: () => "That won't light."
  },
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
    words: ['give', 'offer', 'feed', 'put', 'insert'],
    takes: 'thing',
    ask: 'Give what?',
    hands: true,
    run: ctx => (ctx.indirect ? ctx.free("It isn't interested.") : ctx.ask('Give it to whom?', `give ${ctx.words} to`))
  },
  throw: {
    words: ['throw', 'toss', 'hurl'],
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
  talk: { words: ['talk', 'speak', 'ask', 'greet'], takes: 'thing', ask: 'Talk to whom?', guess: true, run: () => "It doesn't answer." },
  eat: { words: ['eat', 'taste'], takes: 'thing', ask: 'Eat what?', guess: true, run: ctx => ctx.free("You aren't that hungry.") },
  drink: { words: ['drink', 'sip', 'quaff'], takes: 'thing', ask: 'Drink what?', guess: true, run: ctx => ctx.free("You can't drink that.") },
  use: { words: ['use'], takes: 'thing', ask: 'Use what?', run: () => "You can't think how to use that here." },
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
