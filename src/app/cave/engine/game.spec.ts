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
  facts: { guard: 'asleep' | 'awake'; struck: number; tally: Record<string, number>; vault: { dust: string; swept: number } };
  past: { best: number };
}

const WORLD: World<TestIds> = {
  version: 1,
  start: 'hall',
  facts: { guard: 'asleep', struck: 0, tally: {}, vault: { dust: 'thick', swept: 0 } },
  past: { best: 0 },
  vitals: () => ({ text: 'Fine', gauges: [], tags: [], full: true, low: false }),
  levels: { 0: 'Test' },
  feats: { vault: 'Vaulter' },
  waysOut: { outside: 'the hatch' },
  carried: ['lamp'],
  everywhere: [],
  rooms: {
    hall: { name: 'Hall', mark: 'h', at: [0, 0, 0], look: 'A hall.', silence: state => (state.facts.vault.dust === 'asking' ? 'wait' : undefined), exits: { east: 'vault', up: { out: 'outside', say: 'Out you go.' } }, things: ['pole', 'rope', 'iron', 'wooden'] },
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
  sayings: {
    hello: 'Hello.',
    vanish: ctx => {
      ctx.leave('outside', false);
      return 'Poof.';
    },
    haggle: ctx => ctx.offer('Take the rope?', 'take rope'),
    guess: ctx => {
      ctx.state.facts.vault.dust = 'asking';
      return ctx.ask('What am I?', 'answer');
    }
  },
  points: { vault: 10 },
  ranks: [
    [10, 'Winner'],
    [0, 'Beginner']
  ],
  spells: {
    tags: spell => (spell.damage.includes('fire') ? ['fire'] : spell.id === 'light' ? ['light'] : []),
    likeCommands: ['speak to stone'],
    byId: {},
    byTag: { fire: 'Whoosh.' },
    otherwise: 'Nothing.'
  }
};

const SPELLS: Spellbook = new Map(
  [
    { id: 'fire-bolt', name: 'Fire Bolt', level: 0, school: 'evocation', damage: ['fire'] },
    { id: 'speak-to-stone', name: 'Speak to Stone', level: 1, school: 'divination', damage: [] },
    { id: 'light', name: 'Light', level: 0, school: 'evocation', damage: [] }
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
      expect(play('take all')).toEqual(['Taken: an iron spike.', 'Taken: a wooden spike.']);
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
      play('e.w.e');
      expect(game.state.room).toBe('vault');
      play('w');
      expect(play('take rope. e then west')).toEqual(['Taken.', 'Vault', 'A vault.', 'Hall', 'A hall.', 'You see a 10-foot pole, an iron spike, and a wooden spike here.']);
    });

    it('suggests a verb for a typo, and leaves nonsense alone', () => {
      expect(play('exmaine rope')).toEqual(['I don\'t know how to "exmaine rope". Did you mean "examine"?']);
      for (const [typo, meant] of [['esat', 'east'], ['norht', 'north'], ['dwon', 'down']]) {
        expect(play(typo)[0], typo).toContain(`Did you mean "${meant}"?`);
      }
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
      // the only thing here that minds being prodded
      expect(play('use pole')).toEqual(['It creaks.']);
      play('w');
      expect(play('use pole')).toEqual(['Use it on what?']);
      expect(play('on the iron spike')).toEqual(['You give it a good prod. Nothing happens.']);
    });

    it('wants a tool in your hand, not on the floor', () => {
      const { turns } = game.state;
      for (const command of ['use pole', 'use rope', 'tie rope to iron spike', 'use pole on iron spike', 'open iron spike with pole']) {
        expect(play(command), command).toEqual(["You aren't carrying that."]);
      }
      expect(game.state.turns).toBe(turns);
    });

    it('looks around', () => {
      const seen = play('look');
      expect(play('look around')).toEqual(seen);
      expect(play('look around the hall')).toEqual(seen);
    });

    it('knows what is only scenery, and what is not there at all', () => {
      expect(play('x hall')).toEqual(["There's nothing special about the hall."]);
      expect(play('x vault')).toEqual(['You see no vault here.']);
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
      for (const how of ['fire bolt chest', 'firebolt the chest', 'firebolt at chest', 'cast firebolt chest']) {
        expect(play(how), how).toEqual(['The chest smoulders.']);
      }
      expect(play('firebolt unicorn')).toEqual(['You see no unicorn here.']);
      expect(play('light chest')).toEqual(play('light the chest')); // a command first
      expect(play('cast speak to stone')).toEqual(['Nothing.']);
      expect(play('speak to stone')).toEqual(['Nothing.']);
      expect(play('cast fire bolt at unicorn')).toEqual(['You see no unicorn here.']);
      expect(play('cast fire blot')).toEqual(["You don't know fire blot. Did you mean Fire Bolt?"]);
    });

    it('finishes words, with only what has come up so far', () => {
      const ends = (text: string) => game.complete(text);
      expect(ends('')).toEqual([]);
      expect(ends('exam')).toEqual(['examine']);
      expect(ends('x r')).toEqual([]);
      play('light lamp. look');
      expect(ends('x r')).toEqual(['x rope']);
      expect(ends('look. X  the r')).toEqual(['look. x the rope']);
      expect(ends('take wo')).toEqual(['take wooden spike', 'take wooden']);
      expect(ends('take the ')).toContain('take the rope');
      expect(ends('take ')).not.toContain('take lamp');
      expect(ends('drop ')).toEqual(['drop lamp']);
      expect(ends('go ')).toEqual(['go east', 'go up']);
      expect(ends('x gu')).toEqual([]); // next door
      expect(ends('cast f')).toEqual(['cast fire bolt']);
      expect(ends('cast ')).toEqual([]);
      expect(ends('fire b')).toEqual(['fire bolt']);
      expect(ends('cast fire bolt at ro')).toEqual(['cast fire bolt at rope']);
      expect(ends('fire bolt ro')).toEqual(['fire bolt rope']);
      expect(ends('say ro')).toEqual([]);
    });

    it('lists the ways on, takes no time over it, and only with a light', () => {
      game.state.lit = false;
      const dark = play('exits');
      play('light lamp');
      const { turns } = game.state;
      const [ways] = play('exits');
      expect(ways).toContain('east not tried yet');
      expect([ways]).not.toEqual(dark);
      expect(play('show me the exits')).toEqual([ways]);
      play('e. w');
      expect(play('exits')[0]).toContain('east to Vault');
      expect(game.state.turns).toBe(turns + 2);
    });

    it('says when you earn a feat, once', () => {
      const rewards = (command: string) => game.play(command).lines.filter(line => line.kind === 'reward');
      expect(rewards('light lamp')).toEqual([]);
      expect(rewards('e').map(({ text }) => text)).toEqual(['[New Feat - Vaulter - +10 points]']);
      expect(rewards('w. e')).toEqual([]);
    });

    it('keeps a journal over every delve', () => {
      const [feats, ways] = play('journal');
      expect(feats).not.toContain('Vaulter');
      expect([feats, ways].map(line => /\d of \d/.exec(line)?.[0])).toEqual(['0 of 1', '0 of 1']);
      play('light lamp. e. w. up');
      expect(game.state).toMatchObject({ feats: [], earned: ['vault'], waysOut: ['outside'] });
      play('light lamp. e. restart. restart');
      expect(play('trophies')).toEqual([expect.stringContaining('1 of 1 (Vaulter)'), expect.stringContaining('the hatch')]);
    });

    it('takes money to be for paying', () => {
      play('e');
      for (const command of ['pay guard', 'pay the guard 5 gp', 'give 5 gold to the guard', 'put gold in the guard', 'throw some coins at the guard', 'donate to guard',
        'pay guard 5', 'pay the guard to open up', 'pay the guard for the rope', 'leave 5 gp with the guard']) {
        expect(play(command), command).toEqual(['It has no use for gold.']);
      }
      expect(play('drop gold')).toEqual(['You see no gold here.']);
    });

    it('finds a direction among other words, and asks when there is none', () => {
      play('flee to the east');
      expect(game.state.room).toBe('vault');
      const { turns } = game.state;
      expect(play('flee')[0]).toContain('Which way?');
      expect(play('run away')[0]).toContain('Which way?');
      expect(game.state.turns).toBe(turns);
      play('crawl west');
      expect(game.state.room).toBe('hall');
      expect(game.play('go up the stairs').leave).toEqual({ to: 'outside', done: true });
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
      expect(turn.lines.map(line => line.text)).toEqual(['Out you go.', 'Your score is 10 of 10, with 1 of 1 feats, in 5 moves. This gives you the rank of Winner.']);
      expect(game.state).toMatchObject({ turns: 0, lit: false, places: {}, feats: [], seen: ['hall', 'vault'] });
    });

    it('keeps your place when something only takes you off the page', () => {
      play('e');
      expect(game.play('vanish').leave).toEqual({ to: 'outside', done: false });
      expect(game.state.room).toBe('vault');
    });

    it('takes "leave" to mean walking out, or putting something down', () => {
      for (const command of ['leave', 'exit', 'leave the vault', 'exit west', 'leave by the west door']) {
        play('e');
        expect(game.play(command).leave, command).toBeUndefined();
        expect(game.state.room, command).toBe('hall');
      }
      // there's more than one way out of here
      for (const command of ['leave', 'exit the hall', 'leave the rope']) {
        expect(play(command)[0], command).toContain('Which way?');
      }
      play('take rope. e');
      for (const command of ['leave the rope here', 'leave it', 'leave everything']) {
        play('take rope');
        play(command);
        expect(placeOf(WORLD, game.state, 'rope'), command).toBe('vault');
      }
      expect(game.state.room).toBe('vault');
    });

    it('takes yes or no for an answer', () => {
      play('haggle');
      play('no');
      expect(play('yes')[0]).toContain("don't know how");
      play('haggle');
      play('yes');
      expect(placeOf(WORLD, game.state, 'rope')).toBe('carried');
      play('exmaine rope');
      expect(play('yes')).toEqual(['Rope.']);
      play('cast fire blot at the pole');
      expect(play('ok')).toEqual(['Whoosh.']);
      // only straight away
      play('haggle. look');
      expect(play('yes')[0]).toContain("don't know how");
    });

    it('takes nothing at all for an answer, but only when asked', () => {
      expect(play('')).toEqual([]);
      expect(game.takesSilence()).toBe(false);
      play('guess');
      expect(game.takesSilence()).toBe(true);
      // looking around first doesn't change that, but walking away does
      play('look. x rope');
      expect(play('')).toEqual(['Time passes.']);
      play('e');
      expect(play('')).toEqual([]);
    });

    it('knows a few phrases by more than their first word', () => {
      play('e');
      expect(play('get in the chest')).toEqual(["You can't get into that."]);
      expect(play('knock on the chest')).toEqual(["It doesn't answer."]);
      expect(play('say hello to the guard')).toEqual(["It doesn't answer."]);
      expect(play('set fire to the chest')).toEqual(["That won't light."]);
      expect(play('say hello')).toEqual(['Hello.']);
      expect(play('say nothing')).toEqual(play('wait'));
      expect(play('stay quiet')).toEqual(['Time passes.']);
      play('w');
      expect(play('put on the rope')).toEqual(['Taken.']);
    });

    it('works out who gets what, whichever comes first', () => {
      play('take rope. e');
      for (const command of ['give rope to guard', 'give guard the rope', 'feed the guard a rope']) {
        expect(play(command), command).toEqual(["It isn't interested."]);
      }
    });

    it('works out what a leading "with" goes with', () => {
      play('take pole and rope. e');
      expect(play('prod with pole')).toEqual(['It creaks.']);
      expect(play('talk with the guard')).toEqual(["It doesn't answer."]);
      expect(play('prod with unicorn')).toEqual(['You see no unicorn here.']);
      expect(play('attack with rope')[0]).toBe('The guard wakes.');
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
    saved.facts = { guard: 'awake', struck: 'often', gone: true, tally: { steps: 3 }, vault: { dust: 'gone', swept: 'often', gone: true } };
    const state = readState(WORLD, saved)!;
    expect(state.feats).toEqual(['vault']);
    expect(state.places).toEqual({ rope: 'carried' });
    expect(state.facts).toEqual({ guard: 'awake', struck: 0, tally: { steps: 3 }, vault: { dust: 'gone', swept: 0 } });
    expect(new Game(WORLD, state).play('score').lines[0].text).toContain('10 of 10');

    // and if whole parts of it are missing
    expect(readState(WORLD, { version: 1, room: 'hall' })).toMatchObject({ gold: 0, places: {}, facts: WORLD.facts, feats: [], seen: [] });
  });

  it('knows when a command needs the spell list', () => {
    const wants = (command: string) => new Game(WORLD, newState(WORLD, 1)).wantsSpells(command);
    expect(['cast', 'cast light', 'fire bolt', 'look. fire bolt', 'speak to stone', 'firebolt guard', 'sleep guard'].map(wants)).toEqual([true, true, true, true, true, true, true]);
    expect(['look', 'light lamp', 'hello', 'x fire bolt'].map(wants)).toEqual([false, false, false, false]);
    expect(game.wantsSpells('cast light')).toBe(false);
  });

  it('rolls the same dice from the same seed', () => {
    const rolls = () => new Game(WORLD, newState(WORLD, 42)).play('roll 8d6').lines[0].text;
    expect(rolls()).toBe(rolls());
  });
});
