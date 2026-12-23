import { asText, tally } from '../replies';
import { Verb } from './verb';

export const MOVEMENT = {
  go: {
    words: ['go', 'move', 'walk', 'run', 'head'],
    takes: 'direction',
    run: ctx => {
      const { state, world, direction } = ctx;
      const exit = direction && world.rooms[state.room].exits[direction];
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
      const blocked = asText(ctx, exit.blocked);
      if (blocked) {
        return blocked;
      }
      state.room = exit.to;
      return '';
    }
  },
  jump: { words: ['jump', 'leap'], takes: 'nothing', run: () => 'Wheeeeeee!' },
  wait: { words: ['wait', 'z', 'rest', 'sleep'], takes: 'nothing', run: () => 'Time passes.' },
  leave: {
    words: ['leave', 'exit', 'quit', 'home'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      ctx.leave(ctx.world.quit.to, false);
      return ctx.world.quit.say;
    }
  }
} satisfies Record<string, Verb>;
