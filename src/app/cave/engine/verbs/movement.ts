import { asText, tally } from '../replies';
import { Verb } from './verb';

export const MOVEMENT = {
  go: {
    words: ['go', 'move', 'walk', 'run', 'head', 'flee'],
    takes: 'direction',
    run: ctx => {
      const { state, direction } = ctx;
      const from = state.room;
      const exit = direction && ctx.exits()[direction];
      if (!exit) {
        return direction === 'up' || direction === 'down' ? "There's no way to go that way." : 'Solid rock. You bump your nose.';
      }
      if (typeof exit !== 'object') {
        state.room = exit;
        return '';
      }
      if ('out' in exit) {
        ctx.say(asText(ctx, exit.say));
        ctx.leave(exit.out, true);
        return tally(ctx);
      }
      const blocked = exit.blocked && asText(ctx, exit.blocked);
      // whatever stops you can also land you somewhere else, like a pit
      if (blocked || state.room !== from) {
        return blocked || '';
      }
      state.room = exit.to;
      return '';
    }
  },
  jump: { words: ['jump', 'leap'], takes: 'nothing', run: () => 'Wheeeeeee!' },
  enter: { words: ['enter', 'crawl', 'climb', 'ride', 'board', 'sit'], takes: 'thing', ask: 'Enter what?', run: () => "You can't get into that." },
  cross: { words: ['cross', 'follow'], takes: 'thing', ask: 'Cross what?', run: () => "That doesn't lead anywhere." },
  swim: { words: ['swim', 'wade'], takes: 'nothing', run: () => "There isn't enough water here for that." },
  wait: { words: ['wait', 'z'], takes: 'nothing', run: () => 'Time passes.' },
  rest: { words: ['rest', 'sleep', 'camp'], takes: 'nothing', run: () => 'Time passes.' },
  // the game turns this into "go" or "drop" first. it never leaves the page: that's what the site menu is for
  leave: { words: ['leave', 'exit'], takes: 'words', run: () => null }
} satisfies Record<string, Verb>;
