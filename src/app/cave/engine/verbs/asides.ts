import { rollDice } from 'src/app/shared/dice/dice';
import { drawMap, waysOn } from '../map';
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
      ctx.world.help.forEach(line => ctx.say(line, 'help'));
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
      if (!ctx.state.lit) {
        return "It's too dark to read your map.";
      }
      ctx.say(map.title, 'system');
      ctx.say(map.text, 'map', map.alt);
      ctx.say(map.key.join('   '), 'system');
      return '';
    }
  },
  exits: {
    words: ['exits'],
    takes: 'nothing',
    free: true,
    run: ctx => {
      if (!ctx.state.lit) {
        return "It's too dark to see any exits.";
      }
      ctx.say(`Ways on: ${waysOn(ctx.world, ctx.state)}.`, 'room');
      return '';
    }
  },
  health: { words: ['health', 'hp', 'mana', 'status', 'diagnose'], takes: 'nothing', free: true, run: ctx => ctx.world.vitals(ctx.state).text },
  // everything you've managed, over every delve
  journal: {
    words: ['journal', 'trophies'],
    takes: 'nothing',
    free: true,
    run: ({ state, world, say }) => {
      const count = (found: string[], all: object) => `${found.length} of ${Object.keys(all).length}${found.length ? ` (${found.join(', ')})` : ''}.`;
      say(`Feats: ${count(state.earned.map(feat => world.feats[feat]), world.feats)}`);
      say(`Ways out found: ${count(state.waysOut.map(way => world.waysOut[way]), world.waysOut)}`);
      return '';
    }
  },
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
  undo: { words: ['undo'], takes: 'nothing', free: true, run: () => "What's done is done." },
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
