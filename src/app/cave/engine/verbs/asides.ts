import { rollDice } from 'src/app/shared/dice/dice';
import { drawMap } from '../map';
import { nextRandom } from '../random';
import { asText, tally } from '../replies';
import { Verb } from './verb';

// commands for the player rather than the character: none of them take any time
export const ASIDES = {
  help: {
    words: ['help', '?'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      ctx.world.help.forEach(line => ctx.say(line));
      return '';
    }
  },
  inventory: {
    words: ['inventory', 'i', 'inv'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      const carried = ctx.present().filter(thing => ctx.placeOf(thing) === 'carried');
      const names = carried.map(thing => asText(ctx, ctx.world.things[thing].name));
      ctx.say(`You are carrying: ${[...names, `${ctx.state.gold} gp`].join(', ')}.`, 'inventory');
      return '';
    }
  },
  map: {
    words: ['map', 'm'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      const map = drawMap(ctx.world, ctx.state);
      if (!map) {
        return "You can't map what you can't see.";
      }
      ctx.say(map.text, 'map', map.alt);
      ctx.say(map.key.join('   '), 'system');
      return '';
    }
  },
  health: { words: ['health', 'hp', 'mana', 'status'], takes: 'nothing', free: true, run: ctx => ctx.world.vitals(ctx.state).text },
  score: { words: ['score'], takes: 'nothing', free: true, run: ctx => tally(ctx) },
  roll: {
    words: ['roll'],
    takes: 'words',
    free: true,
    run: ctx => {
      const formula = ctx.words || '1d20';
      const result = rollDice(formula, 'normal', undefined, () => nextRandom(ctx.state));
      if (!result) {
        return `"${formula}" isn't a roll the Weave understands.`;
      }
      const dice = result.dice.map(die => die.value).join(', ');
      return `${formula}: [${dice}] = ${result.total}${result.natural === 20 ? '. CRIT!!' : ''}`;
    }
  },
  save: {
    words: ['save', 'restore', 'load', 'quit', 'home'],
    takes: 'nothing',
    free: true,
    run: () => 'Your place is kept as you go. Come back whenever you like.'
  },
  restart: {
    words: ['restart'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      if (!ctx.repeated) {
        return ctx.offer('Start from the top? Type restart once more to be sure.', 'restart');
      }
      ctx.restart();
      return 'You start from the top.';
    }
  },
  clear: {
    words: ['clear'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      ctx.clear();
      return '';
    }
  }
} satisfies Record<string, Verb>;
