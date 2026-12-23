import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveIds, ChasmFacts, Facts, RoomId, ThingId, WANDERERS } from './ids';

type SomeFacts = Partial<Omit<Facts, 'chasm'>> & { chasm?: Partial<ChasmFacts> };

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
const spells = toSpellbook(JSON.parse(readFileSync(file, 'utf8')).spell.map((spell: any) => normalizeSpell(spell)));

describe('the chasm', () => {
  let game: Game<CaveIds>;
  const play = (commands: string) => game.play(commands);
  const facts = () => game.state.facts;
  const chasm = () => facts().chasm;

  // drops you in a room with the torch lit, carrying what you like, with nothing wandering in
  function start(room: RoomId, carrying: ThingId[] = [], { chasm, ...more }: SomeFacts = {}, seed = 1): void {
    const state = { ...newState(CAVE, seed), room, lit: true };
    carrying.forEach(thing => (state.places[thing] = 'carried'));
    WANDERERS.forEach(id => (state.places[id] = 'carvings'));
    Object.assign(state.facts, more);
    Object.assign(state.facts.chasm, chasm);
    game = new Game(CAVE, state, spells);
  }

  // with the legally distinct Balrog right behind you
  function chased(room: RoomId, carrying: ThingId[] = [], seed = 1): void {
    start(room, carrying, { chasm: { balrog: 'awake' } }, seed);
    game.state.places.balrog = room;
    facts().hp = 100;
  }

  beforeEach(() => start('bridge'));

  describe('the bridge', () => {
    it('goes to the mine until you break it', () => {
      play('n. s');
      expect(game.state.room).toBe('bridge');
      for (const how of ['attack bridge', 'smash the bridge', 'break bridge with crowbar', 'cut the bridge', 'cast shatter', 'cast thunderwave']) {
        start('bridge', ['crowbar']);
        play(how);
        expect(chasm().bridge, how).toBe('broken');
        play('n');
        expect(game.state.room, how).toBe('bridge');
      }
    });

    it('can be crossed without a bridge', () => {
      for (const [from, to] of [['bridge', 'mine'], ['mine', 'bridge']] as const) {
        for (const spell of ['fly', 'spider climb', 'misty step']) {
          start(from, [], { chasm: { bridge: 'broken' } });
          play(`cast ${spell}`);
          expect(game.state.room, `${from}: ${spell}`).toBe(to);
        }
      }
    });

    it('can be crossed on a rope', () => {
      for (const from of ['bridge', 'mine'] as const) {
        const hows = ['use rope', ...(from === 'bridge' ? ['throw rope across the gap', 'tie rope to bridge', 'throw rope over the chasm', 'throw rope across', 'throw rope'] : [])];
        for (const how of hows) {
          start(from, ['rope'], { chasm: { bridge: 'broken' } });
          play(how);
          play(from === 'bridge' ? 'cross rope' : 's');
          expect(game.state.room, `${from}: ${how}`).toBe(from === 'bridge' ? 'mine' : 'bridge');
          play(from === 'bridge' ? 's' : 'n');
          expect(game.state.room, `${from}: ${how}`).toBe(from);
        }
      }
      // it's still yours
      start('bridge', ['rope'], { chasm: { bridge: 'broken' } });
      play('use rope. take rope. n');
      expect(game.state).toMatchObject({ room: 'bridge', places: { rope: 'carried' } });
      // from whichever end you're at
      start('bridge', ['rope'], { chasm: { bridge: 'broken' } });
      play('use rope. n. take rope');
      expect(game.state).toMatchObject({ room: 'mine', places: { rope: 'carried' } });
      play('climb down');
      expect(game.state.room).toBe('engineRoom');
      // and no use while there's a bridge
      start('bridge', ['rope']);
      play('use rope');
      expect(game.state.places.rope).toBe('carried');
    });

    it('never strands you', () => {
      start('mine', [], { chasm: { bridge: 'broken' } });
      play('s');
      expect(game.state).toMatchObject({ room: 'engineRoom', facts: { hp: 30 } });
      play('u. s');
      expect(game.state.room).toBe('forge');
    });

    it('can be crossed and climbed down in plain words', () => {
      for (const [how, room] of [['cross bridge', 'mine'], ['cross the bridge', 'mine'], ['cross the chasm', 'mine'], ['cross stone', 'mine'], ['walk across the bridge', 'mine'], ['climb down the steps', 'engineRoom'], ['climb down the chasm', 'engineRoom'], ['climb steps', 'engineRoom'], ['climb down', 'engineRoom'], ['climb railing', 'bridge'], ['x crack', 'bridge']] as const) {
        start('bridge');
        play(how);
        expect(game.state, how).toMatchObject({ room, facts: { hp: 30 } });
      }
      start('forge');
      play('cross the bridge');
      expect(game.state.room).toBe('bridge');
    });

    it('can be jumped off, once or twice', () => {
      for (const how of ['jump', 'jump off the bridge', 'jump into the chasm', 'leap off']) {
        start('bridge');
        play(how);
        expect(game.state.room, how).toBe('engineRoom');
        expect(facts().hp, how).toBeLessThan(30);
      }
      start('bridge');
      play('cast feather fall');
      expect(game.state).toMatchObject({ room: 'engineRoom', facts: { hp: 30 } });
    });

    it('takes whatever is after you down with it', () => {
      for (const how of ['you shall not pass', 'You shall not pass!', 'say you shall not pass', 'attack bridge', 'cast shatter']) {
        chased('bridge');
        play(how);
        expect(game.state, how).toMatchObject({ places: { balrog: 'nowhere', whip: 'bridge' }, facts: { chasm: { bridge: 'broken', balrog: 'gone' } } });
        expect(game.state.feats, how).toContain('balrog');
        expect(game.state.room, how).toBe('bridge');
      }
      chased('bridge');
      play('cast gust of wind');
      expect(chasm()).toMatchObject({ bridge: 'whole', balrog: 'gone' });
    });

    it('stays up if nobody is trying to pass', () => {
      play('you shall not pass');
      expect(chasm().bridge).toBe('whole');
    });

    it('has one more surprise in it', () => {
      chased('bridge');
      game.state.gold = 60;
      play('you shall not pass');
      const { hp } = facts();
      play('wait');
      expect(game.state.room).toBe('engineRoom');
      expect(facts().hp).toBeLessThan(hp);
      expect(game.state.gold).toBe(30);

      for (const how of ['cut whip with sword', 'cut whip', 'attack whip', 'cast misty step', 'cast fire bolt at whip']) {
        chased('bridge', ['sword']);
        play('you shall not pass');
        play(how);
        play('s');
        expect(game.state.room, how).toBe('forge');
      }
      chased('bridge', ['sword']);
      play('you shall not pass');
      play('s');
      expect(game.state.room).toBe('engineRoom');
    });
  });

  describe('the mine', () => {
    const awake = () => chasm().balrog !== 'asleep';

    it('needs a pickaxe', () => {
      start('mine');
      play('dig. take gems');
      expect(game.state.gold).toBe(0);
      for (const how of ['dig', 'mine', 'mine gems', 'dig wall with pickaxe', 'use pickaxe', 'use pickaxe on wall', 'swing pickaxe', 'attack wall with pickaxe', 'delve']) {
        start('mine');
        play('take pickaxe');
        play(how);
        expect(game.state.gold, how).toBe(3);
      }
    });

    it('pays better and better, until you have been too greedy', () => {
      const hauls = Array.from({ length: 200 }, (_, seed) => {
        start('mine', ['pickaxe'], {}, seed + 1);
        play('dig. dig. dig');
        expect(awake()).toBe(false);
        let last = 0;
        while (!awake()) {
          const { gold } = game.state;
          play('dig');
          expect(awake() || game.state.gold - gold > last).toBe(true);
          last = game.state.gold - gold;
        }
        expect(facts().hp).toBe(30);
        return game.state.gold;
      });
      expect(Math.min(...hauls)).toBe(19);
      expect(Math.max(...hauls)).toBe(99);
    });

    it('only minds the digging, not the noise', () => {
      start('mine', ['pickaxe']);
      play('shout. shout. cast shatter. cast thunderwave. say balrog. wait');
      expect(awake()).toBe(false);
    });

    it('gives you a turn to run, and then it follows you', () => {
      for (let seed = 1; seed <= 20; seed++) {
        start('mine', ['pickaxe'], { chasm: { digs: 6 } }, seed);
        play('dig');
        play('enter hole');
        expect(game.state.room).toBe('mine');
        expect(facts().hp).toBe(30);
        facts().hp = 100;
        play('s');
        expect(game.state).toMatchObject({ room: 'bridge', places: { balrog: 'bridge' } });
      }
    });

    it('has a hole in it afterward', () => {
      for (const how of ['d', 'enter hole', 'climb down hole', 'jump in the hole']) {
        start('mine', [], { chasm: { balrog: 'gone' } });
        play(how);
        expect(game.state.room, how).toBe('engineRoom');
      }
      start('mine');
      play('d');
      expect(game.state.room).toBe('mine');
    });
  });

  describe('the legally distinct Balrog', () => {
    it('is always called that', () => {
      chased('forge', ['sword']);
      const { lines } = play('look. x balrog. talk to balrog. attack balrog. pet balrog. cast sleep. cast fire bolt at balrog. wait. wait');
      const named = lines.flatMap(({ text }) => text.match(/(legally distinct )?balrog/gi) ?? []);
      expect(named.length).toBeGreaterThan(3);
      expect(named.filter(name => !/^legally distinct/.test(name))).toEqual([]);
    });

    it('is not put off by a ring, or by the usual spells', () => {
      for (const how of ['wait', 'cast sleep', 'cast charm monster', 'cast fear', 'cast invisibility', 'cast fog cloud']) {
        const hurt = Array.from({ length: 30 }, (_, seed) => {
          chased('forge', ['ring'], seed + 1);
          facts().mines.ring = 'worn';
          play(how);
          return facts().hp < 100;
        });
        expect(hurt, how).toContain(true);
      }
    });
  });

  describe('the spell engine', () => {
    const dials = () => ({ school: chasm().school, level: chasm().level, damage: chasm().damage });

    it('starts out safe to try', () => {
      start('engineRoom');
      expect(play('pull lever').leave).toBeUndefined();
      expect(game.state.room).toBe('engineRoom');
    });

    it('can be set in as many words as you like', () => {
      const cases: [string, Partial<ChasmFacts>][] = [
        ['turn school dial to evocation', { school: 'evocation' }],
        ['set school to necro', { school: 'necromancy' }],
        ['turn the level dial to 3', { level: '3' }],
        ['set level to 3rd', { level: '3' }],
        ['set level to cantrip', { level: '0' }],
        ['set damage to cold', { damage: 'cold' }],
        ['turn damage dial to any', { damage: 'any' }],
        ['set dials to evocation, 3 and fire', { school: 'evocation', level: '3', damage: 'fire' }],
        ['set the dials to any', { school: 'any', level: 'any', damage: 'any' }],
        ['turn school to evocation and damage to any', { school: 'evocation', damage: 'any' }],
        ['set school to any and level to 3', { school: 'any', level: '3' }],
        ['set school and level to any', { school: 'any', level: 'any' }],
        ['set evocation school, any damage and level 2', { school: 'evocation', damage: 'any', level: '2' }],
        ['set dials to any level and fire', { level: 'any', damage: 'fire' }]
      ];
      for (const [how, wanted] of cases) {
        start('engineRoom');
        const before = dials();
        play(how);
        expect(dials(), how).toEqual({ ...before, ...wanted });
      }
    });

    it('takes a bare answer, even one that is also a command', () => {
      for (const [ask, answer, wanted] of [['turn dial', 'illusion', { school: 'illusion' }], ['turn damage dial', 'force', { damage: 'force' }], ['set level', '2', { level: '2' }], ['turn', 'dial to 4', { level: '4' }]] as const) {
        start('engineRoom');
        play(ask);
        play(answer);
        expect(dials(), ask).toMatchObject(wanted);
      }
    });

    it('stays put for settings it does not have', () => {
      start('engineRoom');
      const before = dials();
      play('turn dial to eleven. set level to 12. set school to hard knocks. turn engine');
      expect(dials()).toEqual(before);
    });

    it('learns a spell from having it cast at it', () => {
      start('engineRoom');
      const turn = play('cast fireball at the engine');
      expect(dials()).toEqual({ school: 'evocation', level: '3', damage: 'fire' });
      // it swallowed it
      expect(turn.cast).toBeUndefined();
      expect(facts()).toMatchObject({ hp: 30, mana: 9 });
      play('cast knock at engine');
      expect(dials()).toEqual({ school: spells.get('knock')!.school, level: '2', damage: 'any' });
    });

    it('drops you on the matching spells', () => {
      for (const how of ['pull lever', 'use lever', 'push the lever', 'turn lever', 'eject']) {
        start('engineRoom', [], { chasm: { school: 'evocation', level: '3', damage: 'any' } });
        expect(play(how).leave, how).toEqual({ to: 'spells', done: true, filters: { schools: 'evocation', levels: '3' } });
      }
    });
  });
});
