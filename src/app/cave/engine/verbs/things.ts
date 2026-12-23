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
    words: ['examine', 'x', 'read', 'search', 'inspect'],
    takes: 'thing',
    ask: 'Examine what?',
    free: true,
    run: ctx => {
      const { look } = ctx.world.things[ctx.direct!];
      return typeof look === 'string' ? look : look(ctx);
    }
  },
  take: {
    words: ['take', 'get', 'grab', 'pick'],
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
      return 'Taken.';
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
    words: ['open'],
    takes: 'thing',
    ask: 'Open what?',
    guess: true,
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
    needs: 'long',
    lacking: 'You have nothing long enough to do that from a safe distance.',
    run: () => 'You give it a good prod. Nothing happens.'
  },
  use: { words: ['use'], takes: 'thing', ask: 'Use what?', run: () => "You can't think how to use that here." }
} satisfies Record<string, Verb>;
