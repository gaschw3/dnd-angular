import { beforeEach, describe, expect, it } from 'vitest';

import { Game } from './game';
import { newState, placeOf, readState } from './state';
import { Ids, Spellbook, World } from './types';

// a two-room world of its own, so these check the rules and not the cave
interface TestIds extends Ids {
  room: 'hall' | 'vault';
  thing: 'lamp' | 'pole' | 'rope' | 'iron' | 'wooden' | 'chest' | 'guard';
  tag: 'light' | 'fire';
  feat: 'vault';
  wayOut: 'outside';
  facts: { guard: 'asleep' | 'awake'; struck: number };
}

const WORLD: World<TestIds> = {
  version: 1,
  start: 'hall',
  facts: { guard: 'asleep', struck: 0 },
  carried: ['lamp'],
  everywhere: [],
  rooms: {
    hall: { name: 'Hall', mark: 'h', at: [0, 0, 0], look: 'A hall.', exits: { east: 'vault', up: { out: 'outside', say: 'Out you go.' } }, things: ['pole', 'rope', 'iron', 'wooden'] },
    vault: {
      name: 'Vault',
      mark: 'v',
      at: [1, 0, 0],
      look: 'A vault.',
      exits: { west: 'hall' },
      things: ['chest', 'guard'],
      enter: ctx => {
        ctx.earn('vault');
        return null;
      },
      spells: { fire: 'The vault warms up.' }
    }
  },
  things: {
    lamp: {
      name: 'a lamp',
      words: ['lamp'],
      look: 'A lamp.',
      on: {
        light: ctx => {
          ctx.state.lit = true;
          return 'Light.';
        }
      }
    },
    pole: { name: 'a 10-foot pole', words: ['pole'], look: 'Ten feet of it.', use: 'prod', qualities: ['long'] },
    rope: { name: 'a rope', words: ['rope'], look: 'Rope.' },
    iron: { name: 'an iron spike', words: ['iron', 'spike'], look: 'Iron.' },
    wooden: { name: 'a wooden spike', words: ['wooden', 'spike'], look: 'Wood.' },
    chest: { name: 'a chest', words: ['chest'], look: 'Shut.', fixed: true, on: { prod: 'It creaks.' }, spells: { fire: ctx => (ctx.direct === 'chest' ? 'The chest smoulders.' : null) } },
    guard: {
      name: 'a guard',
      words: ['guard'],
      look: ctx => `The guard is ${ctx.state.facts.guard}.`,
      fixed: true,
      before: ctx => (ctx.state.facts.guard === 'awake' && ctx.verb === 'go' ? 'The guard bars the way.' : null),
      after: ctx => {
        if (ctx.state.facts.guard === 'asleep') {
          return null;
        }
        ctx.state.facts.struck++;
        return 'The guard hits you.';
      },
      on: {
        attack: ctx => {
          ctx.state.facts.guard = 'awake';
          return 'The guard wakes.';
        }
      }
    }
  },
  dark: { look: 'Dark.', thing: 'Too dark.' },
  help: ['Good luck.'],
  sayings: { hello: 'Hello.' },
  quit: { to: 'outside', say: 'Bye.' },
  points: { vault: 10 },
  ranks: [
    [10, 'Winner'],
    [0, 'Beginner']
  ],
  spells: {
    tags: spell => (spell.damage.includes('fire') ? ['fire'] : spell.id === 'light' ? ['light'] : []),
    byId: {},
    byTag: { fire: 'Whoosh.' },
    otherwise: 'Nothing.'
  }
};

const SPELLS: Spellbook = new Map(
  [
    { id: 'fire-bolt', name: 'Fire Bolt', level: 0, damage: ['fire'] },
    { id: 'speak-to-stone', name: 'Speak to Stone', level: 1, damage: [] },
    { id: 'light', name: 'Light', level: 0, damage: [] }
  ].map(spell => [spell.id, spell])
);

describe('Game', () => {
  let game: Game<TestIds>;
  const play = (command: string) => game.play(command).lines.map(line => line.text);

  beforeEach(() => {
    game = new Game(WORLD, newState(WORLD, 1), SPELLS);
  });

  describe('in the dark', () => {
    it('only reaches what you carry', () => {
      expect(play('x lamp')).toEqual(['A lamp.']);
      expect(play('x pole')).toEqual(['Too dark.']);
      expect(play('look')).toEqual(['Dark.']);
    });

    it('keeps rooms off the map until they have been seen', () => {
      expect(game.state.seen).toEqual([]);
      play('light lamp');
      expect(game.state.seen).toEqual(['hall']);
      expect(game.state.wasLit).toBe(true);
    });
  });

  describe('with a light', () => {
    beforeEach(() => void play('light lamp'));

    it('takes, lists and drops things', () => {
      expect(play('take the rope')).toEqual(['Taken.']);
      expect(play('take rope')).toEqual(['You already have that.']);
      expect(play('i')).toEqual(['You are carrying: a lamp, a rope, 0 gp.']);
      play('east');
      play('drop rope');
      expect(placeOf(WORLD, game.state, 'rope')).toBe('vault');
      expect(play('look')).toContain('There is a rope here.');
    });

    it('understands all, lists, it and again', () => {
      expect(play('take rope and pole')).toEqual(['Taken.', 'Taken.']);
      expect(play('take all')).toEqual(['Taken.', 'Taken.']);
      expect(play('take all')).toEqual(["There's nothing here to take."]);
      play('x rope');
      expect(play('drop it')).toEqual(['Dropped.']);
      expect(play('g')).toEqual(["You aren't carrying that."]);
    });

    it('asks when it needs to, and takes a bare answer', () => {
      expect(play('take')).toEqual(['Take what?']);
      expect(play('rope')).toEqual(['Taken.']);
      expect(play('take spike')).toEqual(['Which do you mean, the iron spike or the wooden spike?']);
      expect(play('iron')).toEqual(['Taken.']);
      expect(placeOf(WORLD, game.state, 'iron')).toBe('carried');
    });

    it('runs several commands in one line', () => {
      expect(play('take rope. e then west')).toEqual(['Taken.', 'Vault', 'A vault.', 'Hall', 'A hall.', 'There is a 10-foot pole here.', 'There is an iron spike here.', 'There is a wooden spike here.']);
    });

    it('suggests a verb for a typo, and leaves nonsense alone', () => {
      expect(play('exmaine rope')).toEqual(['I don\'t know how to "exmaine rope". Did you mean "examine"?']);
      expect(play('flibber')).toEqual(['I don\'t know how to "flibber".']);
      expect(play('constructor')).toEqual(['I don\'t know how to "constructor".']);
    });

    it('needs the right tool, and finds it in your pack', () => {
      play('take rope. e');
      expect(play('prod chest')).toEqual(['You have nothing long enough to do that from a safe distance.']);
      expect(play('prod chest with rope')).toEqual(['You have nothing long enough to do that from a safe distance.']);
      play('w. take pole. e');
      expect(play('prod chest')).toEqual(['It creaks.']);
      expect(play('prod chest with pole')).toEqual(['It creaks.']);
      expect(play('use the pole on the chest')).toEqual(['It creaks.']);
      expect(play('use pole')).toEqual(['Use it on what?']);
      expect(play('chest')).toEqual(['It creaks.']);
    });

    it('only counts commands that take time', () => {
      const before = game.state.turns;
      ['help', 'i', 'look', 'x rope', 'map', 'score', 'nonsense', 'take', 'take unicorn', 'cast nonsense', 'hello'].forEach(play);
      expect(game.state.turns).toBe(before);
      play('take rope');
      expect(game.state.turns).toBe(before + 1);
    });

    it('lets creatures stop you, and act once you have', () => {
      play('e');
      expect(play('attack')).toEqual(['The guard wakes.', 'The guard hits you.']);
      expect(play('west')).toEqual(['The guard bars the way.', 'The guard hits you.']);
      expect(play('i')).toHaveLength(1);
      expect(game.state.facts.struck).toBe(2);
    });

    it('asks the target, then the room, then falls back when a spell is cast', () => {
      expect(play('cast fire bolt')).toEqual(['Whoosh.']);
      play('e');
      expect(play('cast fire bolt')).toEqual(['The vault warms up.']);
      expect(play('cast fire bolt at the chest')).toEqual(['The chest smoulders.']);
      expect(play('fire bolt')).toEqual(['The vault warms up.']);
      expect(play('cast speak to stone')).toEqual(['Nothing.']);
      expect(play('cast fire bolt at unicorn')).toEqual(['You see no unicorn here.']);
      expect(play('cast fire blot')).toEqual(["You don't know fire blot. Did you mean Fire Bolt?"]);
    });

    it('asks which one you mean when a spell is aimed at several things', () => {
      expect(play('cast fire bolt at the spike')).toEqual(['Which do you mean, the iron spike or the wooden spike?']);
      const turns = game.state.turns;
      expect(play('iron')).toEqual(['Whoosh.']);
      expect(game.state.turns).toBe(turns + 1);
      expect(play('x it')).toEqual(['Iron.']);
    });

    it('only takes a phrase to mean something when every word fits', () => {
      expect(play('x iron dragon')).toEqual(['You see no iron dragon here.']);
      expect(play('x the brass spike')).toEqual(['You see no brass spike here.']);
      expect(play('x the 10-foot pole')).toEqual(['Ten feet of it.']);
      expect(play('x my iron spike')).toEqual(['Iron.']);
    });

    it('says which effect to play', () => {
      expect(game.play('cast fire bolt').cast).toBe('fire-bolt');
      expect(game.play('look').cast).toBeUndefined();
    });

    it('ends the delve through a way out, but keeps the map', () => {
      play('take rope. e. w');
      const turn = game.play('up. look');
      expect(turn.leave).toEqual({ to: 'outside', done: true });
      expect(turn.lines.map(line => line.text)).toEqual(['Out you go.', 'Your score is 10 of 10, in 5 moves. This gives you the rank of Winner.']);
      expect(game.state).toMatchObject({ turns: 0, lit: false, places: {}, feats: [], seen: ['hall', 'vault'] });
    });

    it('keeps your place when you only leave the page', () => {
      play('e');
      expect(game.play('quit').leave).toEqual({ to: 'outside', done: false });
      expect(game.state.room).toBe('vault');
    });

    it('restarts only when asked twice in a row', () => {
      play('e');
      play('restart');
      play('look');
      play('restart');
      expect(game.state.room).toBe('vault');
      play('restart');
      expect(game.state).toMatchObject({ room: 'hall', turns: 0, lit: false });
    });
  });

  it('leaves the game as it was when a turn goes wrong', () => {
    const broken: World<TestIds> = {
      ...WORLD,
      sayings: {
        boom: ctx => {
          ctx.state.gold = 99;
          throw new Error('boom');
        }
      }
    };
    game = new Game(broken, newState(broken, 1));
    expect(() => game.play('boom')).toThrow('boom');
    expect(game.state.gold).toBe(0);
  });

  it('survives being saved, and drops saves from another version', () => {
    play('light lamp. take rope. e');
    const saved = JSON.parse(JSON.stringify(game.state));
    expect(readState(WORLD, saved)).toEqual(game.state);
    expect(readState(WORLD, { ...saved, version: 0 })).toBeUndefined();
    expect(readState(WORLD, { ...saved, room: 'attic' })).toBeUndefined();
    expect(readState(WORLD, { ...saved, seen: ['hall', 'attic'] })?.seen).toEqual(['hall']);
    expect(readState(WORLD, 'junk')).toBeUndefined();
    expect(readState(WORLD, undefined)).toBeUndefined();
  });

  it('patches over small changes to the cave in a save', () => {
    play('light lamp. take rope. e');
    const saved = JSON.parse(JSON.stringify(game.state));
    saved.feats.push('gone');
    saved.places = { ...saved.places, sword: 'carried', pole: 'attic' };
    saved.facts = { guard: 'awake', struck: 'often', gone: true };
    const state = readState(WORLD, saved)!;
    expect(state.feats).toEqual(['vault']);
    expect(state.places).toEqual({ rope: 'carried' });
    expect(state.facts).toEqual({ guard: 'awake', struck: 0 });
    expect(new Game(WORLD, state).play('score').lines[0].text).toContain('10 of 10');

    // and if whole parts of it are missing
    expect(readState(WORLD, { version: 1, room: 'hall' })).toMatchObject({ gold: 0, places: {}, facts: WORLD.facts, feats: [], seen: [] });
  });

  it('knows when a command needs the spell list', () => {
    const wants = (command: string) => new Game(WORLD, newState(WORLD, 1)).wantsSpells(command);
    expect(['cast', 'cast light', 'fire bolt', 'look. fire bolt'].map(wants)).toEqual([true, true, true, true]);
    expect(['look', 'light lamp', 'hello', 'x fire bolt'].map(wants)).toEqual([false, false, false, false]);
    expect(game.wantsSpells('cast light')).toBe(false);
  });

  it('rolls the same dice from the same seed', () => {
    const rolls = () => new Game(WORLD, newState(WORLD, 42)).play('roll 8d6').lines[0].text;
    expect(rolls()).toBe(rolls());
  });
});
