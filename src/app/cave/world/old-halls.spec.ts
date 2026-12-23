import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState, readKept, readState } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveIds, Facts, GEAR, OldHallsFacts, Past, RoomId, ThingId, WANDERERS } from './ids';
import { NO_PAST } from './past';

type SomeFacts = Partial<Omit<Facts, 'oldHalls'>> & { oldHalls?: Partial<OldHallsFacts> };

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
const spells = toSpellbook(JSON.parse(readFileSync(file, 'utf8')).spell.map((spell: any) => normalizeSpell(spell)));

describe('danger', () => {
  let game: Game<CaveIds>;
  const play = (commands: string) => game.play(commands);
  const said = (commands: string) => play(commands).lines.map(line => line.text).join('\n');
  const facts = () => game.state.facts;
  const halls = () => facts().oldHalls;

  // drops you in a room with the light on, carrying what you like. wanderers are kept away, unless you say which room is spiked
  function start(room: RoomId, carrying: ThingId[] = [], { oldHalls, ...more }: SomeFacts = {}, seed = 1): void {
    const state = { ...newState(CAVE, seed), room, lit: true };
    carrying.forEach(thing => (state.places[thing] = 'carried'));
    Object.assign(state.facts, { spiked: room, ...more });
    Object.assign(state.facts.oldHalls, oldHalls);
    if (more.spiked === undefined) {
      WANDERERS.forEach(id => (state.places[id] = 'carvings')); // busy elsewhere
    }
    game = new Game(CAVE, state, spells);
  }

  // the same thing with one seed after another, until it comes out the way that's wanted
  function untilSeed(setUp: (seed: number) => void, wanted: () => boolean): void {
    for (let seed = 1; seed <= 200; seed++) {
      setUp(seed);
      if (wanted()) {
        return;
      }
    }
    throw new Error('never happened in 200 tries');
  }

  function fight(target: ThingId): void {
    for (let round = 0; round < 60 && game.state.places[target] !== 'nowhere'; round++) {
      facts().hp = 30;
      play(`attack ${CAVE.things[target].words[0]}`);
    }
    expect(game.state.places[target]).toBe('nowhere');
  }

  beforeEach(() => start('landing'));

  describe('dying', () => {
    it('ends the delve, and leaves your body for the next one to loot', () => {
      start('landing', ['rope', 'mirror'], { hp: 1 });
      game.state.gold = 31;
      game.state.places.zombie = 'landing';
      let turn = play('wait');
      for (let round = 0; round < 50 && !turn.over; round++) {
        turn = play('wait');
      }
      expect(turn.over).toBe(true);

      // back at the top with nothing but what you set out with, and the map
      expect(game.state).toMatchObject({ room: 'cave', turns: 0, gold: 0, lit: false, facts: { hp: 30, mana: 12 } });
      expect(game.state.seen).toContain('landing');
      expect(game.state.past.body).toMatchObject({ room: 'landing', gold: 31, things: ['rope', 'mirror'], stone: false });

      play('light. e. e');
      expect(said('look')).not.toContain('yours');
      play('n. take all');
      // the body has the rope and the mirror, so the pack doesn't
      expect(GEAR.filter(thing => game.state.places[thing] === 'carried')).toHaveLength(3);
      expect(game.state.places).toMatchObject({ rope: 'nowhere', mirror: 'nowhere' });

      play('drop all');
      play('s. d. loot body');
      expect(game.state).toMatchObject({ room: 'landing', gold: 31, places: { rope: 'carried', mirror: 'carried', body: 'nowhere' } });
      expect(game.state.past.body).toBeNull();
      play('loot body');
      expect(game.state.gold).toBe(31);
    });

    it('leaves what you have no hands for on the floor', () => {
      start('landing', ['oil', 'chalk']);
      game.state.past.body = { room: 'landing', gold: 7, things: ['potion', 'rope', 'mirror', 'crowbar'], stone: false };
      game.state.places.body = 'landing';
      play('loot body');
      // the potion isn't gear, so it doesn't count
      expect(game.state).toMatchObject({
        gold: 7,
        places: { potion: 'carried', oil: 'carried', chalk: 'carried', rope: 'carried', mirror: 'landing', crowbar: 'landing', body: 'nowhere' }
      });
      play('take mirror');
      expect(game.state.places.mirror).toBe('landing');
      play('drop chalk. take mirror');
      expect(game.state.places.mirror).toBe('carried');
    });

    it('stops everything else you typed', () => {
      start('face');
      const turn = play('enter mouth. n. n');
      expect(turn.over).toBe(true);
      expect(game.state).toMatchObject({ room: 'cave', turns: 0 });
    });

    it('leaves nothing if there is nothing left', () => {
      start('face', ['rope']);
      play('climb into the mouth');
      expect(game.state.past.body).toBeNull();
    });

    it('happens to anyone who lingers in the dark', () => {
      game = new Game(CAVE, newState(CAVE, 1), spells);
      expect(play('e. e. rest').over).toBe(true);
      expect(game.state.past.body).toMatchObject({ room: 'cave', gold: 0 });
    });

    it('only keeps the latest body', () => {
      start('hall', [], { hp: 1 });
      game.state.past.body = { room: 'crypt', gold: 50, things: ['oil'], stone: false };
      play('e');
      expect(game.state.past.body).toMatchObject({ room: 'pit', gold: 0, things: [] });
      expect(game.state.places.oil).toBeUndefined();
    });

    it('forgets a body the cave no longer has room for', () => {
      const past: Past = { ...NO_PAST, best: 5, body: { room: 'attic' as RoomId, gold: 5, things: [], stone: false }, died: true };
      expect(newState(CAVE, 1, readKept(CAVE, { past }))).toMatchObject({ past: { best: 5, body: null }, places: {} });
      const odd: Past = { ...NO_PAST, body: { room: 'crypt' as RoomId, gold: 5, things: ['rope', 'tin whistle' as ThingId], stone: false }, died: true };
      expect(newState(CAVE, 1, readKept(CAVE, { past: odd })).past.body?.things).toEqual(['rope']);

      // nor does it trip up a delve that's already under way
      start('crypt');
      game.state.past.body = odd.body;
      game.state.places.body = 'crypt';
      game = new Game(CAVE, readState(CAVE, JSON.parse(JSON.stringify(game.state)))!, spells);
      play('loot body');
      expect(game.state).toMatchObject({ gold: 5, places: { rope: 'carried', body: 'nowhere' }, past: { body: null } });
    });
  });

  it('remembers your best haul when you get out', () => {
    start('cave', ['rope']);
    game.state.gold = 40;
    expect(play('up').leave).toEqual({ to: 'home', done: true });
    expect(game.state).toMatchObject({ gold: 0, past: { best: 40, body: null } });
    game.state.gold = 12;
    game.state.places.rope = 'carried';
    play('light. up');
    expect(game.state.past.best).toBe(40);
    expect(said('score')).toContain('40');
  });

  describe('fighting', () => {
    it('hurts, and stops hurting once they are dead', () => {
      game.state.places.rat = 'landing';
      untilSeed(
        seed => {
          start('landing', [], {}, seed);
          game.state.places.rat = 'landing';
          play('wait');
        },
        () => facts().hp < 30
      );
      fight('rat');
      const { hp } = facts();
      play('wait. wait. wait');
      expect(facts().hp).toBe(hp);
    });

    it('gives them a swing as you leave, and leaves them behind', () => {
      untilSeed(
        seed => {
          start('landing', [], {}, seed);
          game.state.places.zombie = 'landing';
          play('up');
        },
        () => facts().hp < 30
      );
      expect(game.state).toMatchObject({ room: 'camp', places: { zombie: 'landing' } });
    });

    it('does not let you rest', () => {
      start('landing', [], { hp: 5 });
      game.state.places.stirge = 'landing';
      play('rest');
      expect(facts().hp).toBeLessThanOrEqual(5);
    });

    it('can be got out of with a spell', () => {
      for (const spell of ['sleep', 'charm person', 'fear', 'invisibility', 'fog cloud']) {
        untilSeed(
          seed => {
            start('landing', [], {}, seed);
            game.state.places.rat = 'landing';
            play(`cast ${spell}`);
          },
          () => facts().calm.includes('rat')
        );
        const { hp } = facts();
        play('wait. wait. wait');
        expect(facts().hp, spell).toBe(hp);
      }
      // until you hit it
      play('attack rat');
      expect(facts().calm).toEqual([]);
    });

    it('can be hidden from by anything with a mind or not, as long as it has eyes', () => {
      const hides = (id: 'zombie' | 'cube', spell: string) =>
        Array.from({ length: 40 }, (_, seed) => {
          start('landing', [], { oldHalls: { cube: 'loose' } }, seed + 1);
          game.state.places[id] = 'landing';
          play(`cast ${spell}`);
          return facts().calm.includes(id);
        }).some(Boolean);
      for (const spell of ['invisibility', 'fog cloud']) {
        expect(hides('zombie', spell), spell).toBe(true);
        expect(hides('cube', spell), spell).toBe(false);
      }
      for (const spell of ['sleep', 'charm person', 'fear', 'silent image']) {
        expect(hides('zombie', spell), spell).toBe(false);
      }
    });

    it('says once when something is bloodied, and whenever you look', () => {
      const wounded = (cube: number) => {
        start('landing', [], { wounds: { cube }, oldHalls: { cube: 'loose' } });
        game.state.places.cube = 'landing';
      };
      const looks = (cube: number) => {
        wounded(cube);
        return said('x cube');
      };
      expect(looks(11)).not.toContain('bloodied');
      expect(looks(12)).toContain('bloodied');
      // a cantrip does 1 to 10, and this one never misses
      wounded(11);
      expect(play('cast force dart at cube').lines[0].text).toContain('bloodied');
      wounded(12);
      expect(play('cast force dart at cube').lines[0].text).not.toContain('bloodied');
      wounded(0);
      expect(play('cast force dart at cube').lines[0].text).not.toContain('bloodied');

      // a statue doesn't bleed
      start('garden', [], { wounds: { basilisk: 15 }, oldHalls: { basilisk: 'stone' } });
      expect(said('x basilisk')).not.toContain('bloodied');
    });

    it('goes with a sword, by any name', () => {
      for (const how of ['use sword on rat', 'use sword', 'attack rat with sword', 'attack with sword']) {
        untilSeed(
          seed => {
            start('landing', ['sword'], {}, seed);
            game.state.places.rat = 'landing';
            play(how);
          },
          () => !!facts().wounds.rat || game.state.places.rat === 'nowhere'
        );
      }
      start('camp');
      play('wield sword');
      expect(game.state.places.sword).toBe('carried');
    });

    it('hits everyone with a spell, unless it is aimed', () => {
      for (const [cast, untouched] of [['shatter', []], ['shatter at the zombie', ['cube']]] as const) {
        start('landing', [], { oldHalls: { cube: 'loose' } });
        Object.assign(game.state.places, { zombie: 'landing', cube: 'landing' });
        play(`cast ${cast}`);
        const hurt = (id: 'zombie' | 'cube') => !!facts().wounds[id] || game.state.places[id] === 'nowhere';
        expect(['zombie', 'cube'].filter(id => !hurt(id as 'zombie')), cast).toEqual(untouched);
      }
    });

    it('rolls to hit with some spells, and lets monsters save against others', () => {
      // what each one does to a goblin that can take it, over a lot of tries
      const harm = (spell: string) =>
        Array.from({ length: 60 }, (_, seed) => {
          start('landing', [], { oldHalls: { goblin: 'angry' } }, seed + 1);
          Object.assign(game.state.places, { goblin: 'landing' });
          facts().wounds.goblin = -200;
          play(`cast ${spell} at goblin`);
          return facts().wounds.goblin! + 200;
        });
      for (const spell of ['fire bolt', 'guiding bolt', 'sacred flame']) {
        const none = harm(spell).filter(damage => !damage).length;
        expect(none, spell).toBeGreaterThan(5);
        expect(none, spell).toBeLessThan(45);
      }
      for (const spell of ['shatter', 'magic missile', 'force dart']) {
        expect(Math.min(...harm(spell)), spell).toBeGreaterThan(0);
      }
      expect(Math.max(...harm('fire bolt'))).toBeGreaterThan(10); // a crit
    });

    it('is harder for monsters to save against the higher level a spell is', () => {
      const saves = (spell: string) =>
        Array.from({ length: 200 }, (_, seed) => {
          start('landing', [], {}, seed + 1);
          game.state.places.rat = 'landing';
          play(`cast ${spell} at rat`);
          return facts().calm.includes('rat');
        }).filter(calmed => !calmed).length;
      const [first, third, fifth, eighth] = ['charm person', 'fear', 'dominate person', 'dominate monster'].map(saves);
      expect(first).toBeGreaterThan(third);
      expect(third).toBeGreaterThan(fifth);
      expect(fifth).toBeGreaterThan(eighth);
    });

    it('shows a ward while it lasts, and says when it fades', () => {
      start('camp');
      game.state.places.goblin = 'nowhere';
      expect(game.view().vitals.full).toBe(true);
      play('cast shield');
      facts().mana = 12;
      expect(game.view().vitals).toMatchObject({ text: expect.stringContaining('[warded]'), full: false });
      for (let turn = 0; turn < 7; turn++) {
        expect(said('wait')).not.toContain('ward');
      }
      expect(game.view().vitals.text).toContain('[warded]');
      expect(said('wait')).toContain('ward');
      expect(game.view().vitals.full).toBe(true);
    });

    it('marks what hurts and what pays', () => {
      const kinds = (commands: string) => play(commands).lines.map(line => line.kind);
      start('garden', [], { oldHalls: { basilisk: 'stone' } });
      expect(kinds('take goblet')).toContain('reward');
      expect(kinds('take goblet')).not.toContain('reward');
      untilSeed(
        seed => {
          start('landing', [], {}, seed);
          game.state.places.rat = 'landing';
        },
        () => kinds('wait').includes('danger')
      );
      expect(facts().hp).toBeLessThan(30);
    });

    it('stands out when you are badly hurt', () => {
      start('camp', [], { hp: 11 });
      expect(game.view().vitals.low).toBe(false);
      start('camp', [], { hp: 10 });
      expect(game.view().vitals.low).toBe(true);
    });

    it('knows how much health and mana you have left', () => {
      const left = () => game.view().vitals.gauges.map(gauge => gauge.left);
      start('camp', [], { hp: 15, mana: 3 });
      expect(left()).toEqual([0.5, 0.25]);
      // a drain takes it off for good, so sleeping it off isn't a full bar
      start('camp', [], { hp: 24, drained: 6 });
      expect(left()).toEqual([0.8, 1]);
    });

    it('names what your hands are full of, and only that', () => {
      start('camp', ['pole', 'crowbar', 'mirror', 'sword']);
      game.state.places.rope = 'camp';
      const full = said('take rope');
      for (const thing of ['pole', 'crowbar', 'mirror']) {
        expect(full).toContain(thing);
      }
      expect(full).not.toContain('sword');
    });

    it('takes a spell and a target without being told to cast', () => {
      for (const how of ['magic missile goblin', 'magicmissile goblin', 'magic missile at the goblin', 'cast magic missile goblin', 'force dart goblin']) {
        start('landing');
        Object.assign(game.state.places, { goblin: 'landing', cube: 'landing' });
        play(how);
        expect(!!facts().wounds.goblin || game.state.places.goblin === 'nowhere', how).toBe(true);
        expect(facts().wounds.cube, how).toBeUndefined();
      }
      // resting costs no mana
      start('landing');
      game.state.places.goblin = 'landing';
      play('sleep goblin');
      expect(facts().mana).toBeLessThan(12);
      start('landing', [], { mana: 5 });
      play('sleep on the floor');
      expect(facts().mana).toBeGreaterThan(5);
    });

    it('goes better with a flask of oil, or some rations', () => {
      start('landing', ['oil'], { lightFrom: 'spell' });
      game.state.places.rat = 'landing';
      play('throw oil at rat');
      expect(game.state.places).toMatchObject({ rat: 'landing', oil: 'nowhere' }); // no flame

      start('landing', ['oil', 'rations']);
      game.state.places.zombie = 'landing';
      play('use oil on zombie');
      expect(facts().wounds.zombie ?? 16).toBeGreaterThanOrEqual(4);

      // or say what at when you're asked
      for (const how of ['use oil', 'throw oil']) {
        start('landing', ['oil']);
        game.state.places.zombie = 'landing';
        const { turns } = game.state;
        play(how);
        expect(game.state).toMatchObject({ turns, places: { oil: 'carried' } });
        play('the zombie');
        expect(game.state.places.oil, how).toBe('nowhere');
      }

      start('landing', ['rations']);
      game.state.places.rat = 'landing';
      play('throw rations at the rat');
      expect(facts().calm).toContain('rat');
    });
  });

  describe('health and mana', () => {
    it('charges a spell its level, and cantrips nothing', () => {
      play('cast light. cast fire bolt');
      expect(facts().mana).toBe(12);
      play('cast fly');
      expect(facts().mana).toBe(9);
      play('cast wish');
      expect(facts().mana).toBe(0);
      const { turns } = game.state;
      play('cast fly');
      expect(game.state.turns).toBe(turns);
    });

    it('comes back with rest, potions, spells and offerings', () => {
      start('storeroom', [], { hp: 5, mana: 0 });
      play('rest');
      expect(facts().hp).toBeGreaterThan(5);
      expect(facts().hp).toBeLessThan(30);
      expect(facts().mana).toBeGreaterThan(0);

      // a proper bed does it in one
      for (const how of ['rest', 'use bedroll']) {
        start('camp', [], { hp: 5, mana: 0 });
        play(how);
        expect(facts(), how).toMatchObject({ hp: 30, mana: 12 });
      }

      start('storeroom', [], { hp: 5 });
      play('take potion. drink it');
      expect(facts().hp).toBeGreaterThan(5);
      expect(game.state.places.potion).toBe('nowhere');

      start('storeroom', [], { hp: 5 });
      play('cast cure wounds');
      expect(facts().hp).toBeGreaterThan(5);

      start('chapel', [], { hp: 5, mana: 0 });
      play('pay altar');
      expect(facts().hp).toBe(5);
      game.state.gold = 9;
      play('pay altar');
      expect(facts()).toMatchObject({ hp: 30, mana: 12 });
      expect(game.state.gold).toBeLessThan(9);
    });

    it('takes an offering however you put it, but never by surprise', () => {
      for (const how of ['pay altar', 'pay', 'donate', 'tithe 5 gp', 'offer gold to altar', 'offer altar', 'put gold in bowl', 'drop 5 gp in the bowl']) {
        start('chapel', [], { hp: 5 });
        game.state.gold = 9;
        play(how);
        expect(facts().hp, how).toBe(30);
      }
      for (const how of ['pray', 'pray at the altar', 'kneel']) {
        start('chapel', [], { hp: 5 });
        game.state.gold = 9;
        expect(said(how), how).toContain('gp');
        expect(game.state.gold, how).toBe(9);
      }
    });

    it('does not waste a potion on someone who feels fine', () => {
      start('storeroom');
      const { turns } = game.state;
      play('drink potion');
      expect(game.state.turns).toBe(turns);
      expect(game.state.places.potion).toBeUndefined();
    });

    it('comes with a blessing at the altar, which outlasts a spell', () => {
      start('chapel');
      game.state.gold = 5;
      play('pay altar');
      const { wardedUntil } = facts();
      expect(wardedUntil).toBeGreaterThan(game.state.turns);
      play('cast shield');
      expect(facts().wardedUntil).toBe(wardedUntil);
    });
  });

  it('sends things wandering in, but not where you have spiked the doors or in camp', () => {
    const visitors = () => WANDERERS.filter(id => game.state.places[id] === game.state.room);
    const rests = (room: RoomId, spiked: RoomId | '') => {
      const met = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        start(room, [], { spiked, hp: 1 }, seed);
        play('rest');
        visitors().forEach(id => met.add(id));
      }
      return met;
    };
    expect([...rests('chapel', '')].sort()).toEqual([...WANDERERS].sort());
    expect(rests('chapel', 'chapel').size).toBe(0);
    expect(rests('camp', '').size).toBe(0);

    start('chapel', ['spikes'], { spiked: '' });
    play('use spikes');
    expect(game.state).toMatchObject({ facts: { spiked: 'chapel' }, places: { spikes: 'chapel' } });
    // you can see them, but they're used up
    expect(said('look')).toContain('spikes');
    play('take spikes. take all');
    expect(game.state.places.spikes).toBe('chapel');

    // now and then they earn their keep
    untilSeed(
      seed => start('chapel', [], { spiked: 'chapel', hp: 1 }, seed),
      () => play('rest').lines.length > 1
    );
    expect(visitors()).toEqual([]);
  });

  it('will not waste your spikes where nothing wanders in', () => {
    for (const room of ['camp', 'vault', 'hollow', 'garden'] as const) {
      start(room, ['spikes'], { spiked: '' });
      const { turns } = game.state;
      play('use spikes');
      expect(game.state, room).toMatchObject({ turns, facts: { spiked: '' }, places: { spikes: 'carried' } });
    }
  });

  describe('the pack', () => {
    it('lets you carry three things from it', () => {
      start('nook');
      play('take all');
      expect(GEAR.filter(thing => game.state.places[thing] === 'carried')).toHaveLength(3);
      play('take crowbar');
      expect(game.state.places.crowbar).toBeUndefined();
      play('drop pole. take crowbar');
      expect(game.state.places).toMatchObject({ pole: 'nook', crowbar: 'carried' });
    });

    it('has a rope that gets you down the crack', () => {
      start('stream', ['rope']);
      play('use rope. take all. d');
      expect(game.state.room).toBe('hollow');
      play('u. take rope. d');
      expect(game.state).toMatchObject({ room: 'stream', places: { rope: 'carried' } });

      for (const how of ['tie rope', 'tie rope to crack', 'tie the rope to a rock']) {
        start('stream', ['rope']);
        play('climb');
        expect(game.state.room).toBe('stream');
        play(`${how}. climb rope`);
        expect(game.state.room, how).toBe('hollow');
        play('climb root. untie rope');
        expect(game.state).toMatchObject({ room: 'stream', places: { rope: 'carried' } });
      }
    });

    it('is not used up by showing it around', () => {
      start('guardroom', ['potion', 'rations', 'oil'], { hp: 5 });
      play('show potion to goblin. rub potion. show rations. show oil to goblin');
      expect(game.state.places).toMatchObject({ potion: 'carried', rations: 'carried', oil: 'carried' });
    });
  });

  describe('secret doors', () => {
    it.each([['landing', 'west', 'hollow', 'search'], ['hollow', 'east', 'landing', 'search'], ['crypt', 'north', 'vault', 'search north wall']] as const)(
      'has one in the %s that has to be found',
      (room, direction, beyond, search) => {
        for (const how of [search, 'cast find traps', 'cast passwall']) {
          start(room);
          expect(said('map')).not.toContain('Low Hollow');
          play(direction);
          expect(game.state.room).toBe(room);
          play(how);
          play(direction);
          expect(game.state.room, how).toBe(beyond);
        }
      }
    );
  });

  describe('the pit', () => {
    it('catches anyone who walks on, from either side', () => {
      for (const [room, direction] of [['hall', 'e'], ['crossing', 'w']] as const) {
        start(room);
        play(`${direction}. ${direction}`);
        expect(game.state.room).toBe('pit');
        expect(facts().hp).toBeLessThan(30);
        play('up. e');
        expect(game.state.room).toBe('crossing');
      }
    });

    it.each(['search', 'prod floor', 'use pole on the floor', 'cast find traps'])('can be found first with "%s"', how => {
      start('hall', ['pole']);
      play(how);
      play('e');
      expect(game.state).toMatchObject({ room: 'crossing', facts: { hp: 30 } });
    });

    it('takes the Lamplighter instead of you', () => {
      start('landing');
      play('pay lamplighter');
      expect(halls().lamplighter).toBe('waiting');
      game.state.gold = 3;
      play('hire lamplighter. e');
      expect(game.state).toMatchObject({ gold: 0, places: { lamplighter: 'hall' } });
      play('e');
      expect(game.state).toMatchObject({ room: 'hall', facts: { hp: 30, oldHalls: { lamplighter: 'dead', pit: 'open' } } });
    });
  });

  describe('the gelatinous cube', () => {
    it('swallows anyone who walks into it', () => {
      for (const [room, direction] of [['crossing', 'n'], ['garden', 's'], ['chapel', 'e']] as const) {
        start(room);
        play(direction);
        expect(game.state).toMatchObject({ room: 'corridor', facts: { oldHalls: { cube: 'around' } } });
        for (let round = 0; round < 60 && halls().cube === 'around'; round++) {
          facts().hp = 30;
          play('s');
          if (halls().cube === 'around') {
            expect(game.state.room).toBe('corridor');
          }
        }
        expect(halls().cube).toBe('loose');
      }
      facts().hp = 30;
      play('s');
      expect(game.state.room).toBe('crossing');
    });

    it('can be blinked out of, but not run out of', () => {
      for (const spell of ['misty step', 'dimension door', 'teleport']) {
        start('corridor', [], { oldHalls: { cube: 'around' } });
        play(`cast ${spell}`);
        expect(facts(), spell).toMatchObject({ hp: 30, oldHalls: { cube: 'loose' } });
        play('s');
        expect(game.state.room, spell).toBe('crossing');
      }
      start('corridor', [], { oldHalls: { cube: 'around' } });
      expect(play('cast expeditious retreat').leave).toBeUndefined();
      expect(halls().cube).toBe('around');
    });

    it('can be suspected from the crossroads without setting it off', () => {
      start('crossing');
      const suspicious = said('search');
      expect(suspicious).toContain('north');
      expect(halls().cube).toBe('hidden');
      start('crossing', [], { oldHalls: { cube: 'dead' } });
      expect(said('search')).not.toBe(suspicious);
    });

    it('comes out if you poke it, and pays out when it dies', () => {
      start('crossing', ['pole']);
      play('prod corridor');
      expect(game.state).toMatchObject({ room: 'crossing', places: { cube: 'crossing' }, facts: { hp: 30, oldHalls: { cube: 'loose' } } });
      const { gold } = game.state;
      fight('cube');
      expect(game.state.gold).toBeGreaterThan(gold);
      play('n');
      expect(game.state.room).toBe('corridor');
    });
  });

  describe('the statue garden', () => {
    it('is safe until you take something', () => {
      start('garden', [], { oldHalls: { cube: 'dead' } });
      play('x statues. wait. wait. x basilisk. s. n');
      expect(halls()).toMatchObject({ basilisk: 'asleep', stoning: 0 });
      play('take goblet');
      expect(halls().basilisk).toBe('awake');
      expect(game.state.gold).toBeGreaterThan(0);
    });

    it('cannot turn you to stone in the dark, and can be fought there', () => {
      start('garden', ['sword'], { oldHalls: { basilisk: 'awake' } });
      play('douse torch');
      for (let round = 0; round < 60 && halls().basilisk === 'awake'; round++) {
        facts().hp = 30;
        play('attack basilisk');
        expect(halls().stoning).toBe(0);
      }
      expect(halls().basilisk).toBe('dead');
      // it has to be after you for you to find it
      start('garden', ['sword'], { oldHalls: { basilisk: 'asleep' } });
      play('douse torch. attack basilisk');
      expect(halls().basilisk).toBe('asleep');
    });

    it('turns you to stone, and leaves the statue for next time', () => {
      start('garden', ['pole'], { hp: 30, oldHalls: { basilisk: 'awake' } });
      game.state.gold = 8;
      let turn = play('wait');
      while (!turn.leave) {
        if (halls().stoning) {
          turn = play('s');
          expect(turn.leave ? 'garden' : game.state.room).toBe('garden');
        } else {
          turn = play('wait');
        }
      }
      expect(turn.leave).toEqual({ to: 'petrified', done: true });
      expect(game.state).toMatchObject({ room: 'cave', gold: 0, past: { best: 0, body: { room: 'garden', gold: 8, things: ['pole'], stone: true } } });
    });

    it('has your statue in it afterwards, and knows which one you mean', () => {
      const visit = (stone: boolean) => {
        start('garden');
        game.state.past.body = { room: 'garden', gold: 8, things: ['rope'], stone };
        game.state.places.body = 'garden';
      };
      start('garden');
      const crowd = said('x statues');
      expect(said('x statue')).toBe(crowd);
      visit(false);
      expect(said('x statue')).toBe(crowd);
      visit(true);
      expect(said('x statues')).toBe(crowd);
      const mine = said('x new statue');
      expect(mine).not.toBe(crowd);
      expect(said('x statue')).toBe(mine);
      play('search statue');
      expect(game.state).toMatchObject({ gold: 8, places: { rope: 'carried' } });
      expect(said('x statue')).toBe(crowd);
    });

    it('stays stone, whatever you do to it', () => {
      for (const how of ['attack basilisk', 'cast fire bolt at basilisk', 'cast fireball at basilisk', 'cast shatter', 'throw oil at basilisk', 'cast greater restoration']) {
        start('garden', ['oil'], { oldHalls: { basilisk: 'stone' } });
        play(how);
        expect(halls().basilisk, how).toBe('stone');
        expect(facts().wounds, how).toEqual({});
      }
    });

    it('can be beaten with a mirror', () => {
      for (const how of ['show mirror', 'show mirror to basilisk', 'hold up mirror', 'hold the mirror up to the basilisk']) {
        start('garden', ['mirror'], { oldHalls: { basilisk: 'awake' } });
        play(how);
        expect(halls().basilisk, how).toBe('stone');
      }
      start('garden', ['mirror']);
      play('show mirror to basilisk');
      expect(halls().basilisk).toBe('asleep');
      start('garden', ['mirror'], { oldHalls: { basilisk: 'awake', stoning: 1 } });
      play('use mirror');
      expect(halls()).toMatchObject({ basilisk: 'stone', stoning: 0 });
      play('wait. s');
      expect(game.state.room).toBe('corridor');
    });
  });

  it('has a face that eats poles', () => {
    start('face', ['pole', 'rope']);
    play('prod mouth');
    expect(game.view().carrying).toContain('a 5-foot pole');
    play('use pole on mouth. throw rope in mouth. throw torch in mouth');
    expect(game.state.places).toMatchObject({ pole: 'nowhere', rope: 'nowhere' });
    expect(game.view().carrying[0]).toContain('torch');
  });

  it('has a face that only eats people who climb into the mouth', () => {
    for (const how of ['climb face', 'climb the green face', 'enter face']) {
      start('face');
      expect(play(how).over, how).toBeUndefined();
    }
    for (const how of ['climb mouth', 'climb into the mouth', 'enter the mouth']) {
      start('face');
      expect(play(how).over, how).toBe(true);
    }
  });

  it('is where a hired Lamplighter draws the line, once', () => {
    start('face', [], { oldHalls: { lamplighter: 'hired' } });
    game.state.places.lamplighter = 'face';
    expect(play('climb into the mouth').over).toBeUndefined();
    expect(game.state).toMatchObject({ room: 'face', facts: { hp: 30, oldHalls: { lamplighter: 'hired' } } });
    expect(play('climb into the mouth').over).toBe(true);
  });

  it('has emeralds for anyone with a crowbar', () => {
    start('face');
    play('take emeralds');
    expect(game.state.gold).toBe(0);
    for (const how of ['use crowbar on eyes', 'use crowbar', 'pry emeralds', 'pry out the emeralds with the crowbar', 'take emeralds']) {
      start('face', ['crowbar']);
      play(how);
      expect(facts().looted, how).toEqual(['emeralds']);
      expect(game.state.gold).toBeGreaterThan(0);
    }
  });

  it('has a stuck door that can be paid for, pried, picked or shoved', () => {
    start('guardroom');
    play('n');
    expect(game.state.room).toBe('guardroom');
    game.state.gold = 5;
    play('pay goblin. n');
    expect(game.state).toMatchObject({ room: 'storeroom', gold: 0 });
    for (const [how, gear] of [['open door with crowbar', 'crowbar'], ['use crowbar', 'crowbar'], ['pry door', 'crowbar'], ['force door', 'crowbar'], ['pry open the door', 'crowbar'], ['cast knock', 'rope']] as const) {
      start('guardroom', [gear]);
      play(`${how}. n`);
      expect(game.state.room, how).toBe('storeroom');
    }
    // a crowbar on the floor is no help
    start('guardroom');
    game.state.places.crowbar = 'guardroom';
    const { turns } = game.state;
    play('use crowbar. use crowbar on door. open door with crowbar');
    expect(game.state).toMatchObject({ turns, facts: { oldHalls: { door: 'stuck' } } });
    for (let shove = 0; shove < 60 && halls().door === 'stuck'; shove++) {
      play('shove door');
    }
    expect(halls().door).toBe('open');
  });

  it('takes yes for an answer from anyone who wants paying', () => {
    start('landing');
    game.state.gold = 8;
    play('talk to lamplighter. yes');
    expect(game.state).toMatchObject({ gold: 5, facts: { oldHalls: { lamplighter: 'hired' } } });
    game.state.room = 'guardroom';
    play('talk with goblin. sure');
    expect(game.state).toMatchObject({ gold: 0, facts: { oldHalls: { door: 'open' } } });
  });

  it('notices that there is somebody to charm', () => {
    start('vault');
    const alone = ['charm person', 'sleep'].map(spell => said(`cast ${spell}`));
    for (const room of ['guardroom', 'landing'] as const) {
      start(room);
      expect(alone).not.toContain(said('cast charm person'));
      expect(alone).not.toContain(said('cast sleep'));
    }
    // a mimic isn't about to give itself away
    start('hollow');
    expect(alone).toContain(said('cast charm person'));
  });

  it('has a goblin that takes no gold once a spell has settled it', () => {
    start('guardroom', [], { calm: ['goblin'], oldHalls: { goblin: 'angry' } });
    game.state.gold = 10;
    play('pay goblin. talk to goblin. yes. play dice');
    expect(game.state).toMatchObject({ gold: 10, facts: { oldHalls: { door: 'stuck', goblin: 'angry' } } });
  });

  it('puts out the lantern along with your light', () => {
    start('hall', [], { oldHalls: { lamplighter: 'hired' } });
    const alone = said('cast darkness');
    start('hall', [], { oldHalls: { lamplighter: 'hired' } });
    game.state.places.lamplighter = 'hall';
    const together = said('cast darkness');
    expect(game.state.lit).toBe(false);
    expect(together).not.toBe(alone);
    // it was already dark
    expect(said('cast darkness')).not.toBe(together);
    play('light torch');
    expect(game.state.lit).toBe(true);
  });

  it('has a door that hurts if you keep at it, but not with a crowbar', () => {
    const { hp } = CAVE.facts;
    untilSeed(
      seed => {
        start('guardroom', [], {}, seed);
        game.play('bash door');
        expect(game.state.facts.hp).toBe(hp);
        game.play('bash door. bash door');
      },
      () => halls().door === 'stuck'
    );
    expect(game.state.facts.hp).toBeLessThan(hp - 1);
    expect(game.state.facts.hp).toBeGreaterThan(hp - 5);
    const { hp: left } = game.state.facts;
    game.state.places.crowbar = 'carried';
    game.play('pry door');
    expect(halls().door).toBe('open');
    expect(game.state.facts.hp).toBe(left);
  });

  it('has a door you can open in as many words as you like', () => {
    for (const how of ['open door', 'unlock door', 'push the door', 'kick door', 'break the door', 'bash door', 'bash down the door', 'bash the door in', 'break the door down']) {
      start('guardroom', ['crowbar']);
      play(how);
      expect(halls().door, how).toBe('open');
    }
  });

  it('lets you talk and pay in whole sentences', () => {
    for (const how of ['pay the goblin to open the door', 'pay goblin 5', 'pay 5', 'pay for the door', 'give the goblin 5 gold', 'ask the goblin about the door. yes']) {
      start('guardroom');
      game.state.gold = 5;
      play(how);
      expect(game.state, how).toMatchObject({ gold: 0, facts: { oldHalls: { door: 'open' } } });
    }
    for (const how of ['leave 5 gold', 'leave 5 gp on the altar', 'put 5 gold in the bowl', 'donate']) {
      start('chapel', [], { hp: 5 });
      game.state.gold = 5;
      play(how);
      expect(game.state, how).toMatchObject({ gold: 0, facts: { hp: 30 } });
    }
  });

  it('has a goblin who minds its own business until you hit it', () => {
    start('guardroom');
    play('wait. wait. wait');
    expect(facts().hp).toBe(30);
    play('attack goblin');
    expect(halls().goblin === 'angry' || game.state.places.goblin === 'nowhere').toBe(true);
    fight('goblin');
    expect(game.state.gold).toBeGreaterThan(0);
  });

  it('heals the rest of you along with your feet', () => {
    start('garden', [], { hp: 5, oldHalls: { basilisk: 'awake', stoning: 1 } });
    // asleep, so it only comes down to the spell
    game.state.facts.calm = ['basilisk'];
    game.play('cast cure wounds');
    expect(game.state.facts.oldHalls.stoning).toBe(0);
    expect(game.state.facts.hp).toBeGreaterThan(5);
  });

  describe('a game of dice', () => {
    function sitDown(gold: number, more: SomeFacts = {}, seed = 1): void {
      start('guardroom', [], more, seed);
      game.state.gold = gold;
    }

    it('starts however you ask for it', () => {
      for (const how of ['play dice', 'play', 'gamble with goblin', 'dice', 'roll dice', 'throw dice', 'play a game', 'talk to goblin. yes']) {
        sitDown(10, { oldHalls: { door: 'open' } });
        expect(play(how).lines.at(-1)?.text, how).toMatch(/You roll \d+/);
      }
    });

    it('takes a turn, unlike rolling a formula', () => {
      for (const [how, turns] of [['play dice', 1], ['roll dice', 1], ['roll the dice', 1], ['roll 2d6', 0], ['roll', 0]] as const) {
        sitDown(10);
        play(how);
        expect(game.state.turns, how).toBe(turns);
      }
    });

    it('moves the gold one way or the other, and never makes any', () => {
      const results = new Set<number>();
      for (let seed = 1; seed < 30; seed++) {
        sitDown(10, {}, seed);
        const { purse } = halls();
        play('play dice');
        expect(game.state.gold + halls().purse).toBe(10 + purse);
        results.add(Math.sign(game.state.gold - 10));
      }
      expect([...results].sort()).toEqual([-1, 0, 1]);
    });

    it('is over when one of you is broke', () => {
      for (const [gold, purse] of [[1, 6], [10, 1]]) {
        sitDown(gold, { oldHalls: { purse } });
        play('play dice');
        expect(game.state).toMatchObject({ gold, turns: 0, facts: { oldHalls: { purse } } });
      }
    });

    it('is off once you have hit it, and its gold is still there to find', () => {
      sitDown(10, { oldHalls: { goblin: 'angry' } });
      play('play dice');
      expect(game.state.gold).toBe(10);
      fight('goblin');
      expect(game.state.gold).toBe(16);
    });

    it('needs someone to play with', () => {
      sitDown(10);
      game.state.places.goblin = 'nowhere';
      play('play dice. play. roll dice');
      expect(game.state.gold).toBe(10);
    });
  });

  it('has a tomb with a skeleton in the way', () => {
    start('crypt', ['crowbar']);
    play('open tomb. take gold. search tomb');
    expect(game.state).toMatchObject({ gold: 0, places: { skeleton: 'crypt' } });
    fight('skeleton');
    play('search tomb');
    expect(facts().looted).toEqual(['tomb']);
    expect(game.state.gold).toBeGreaterThan(0);
  });

  it('lets you take what it says is there', () => {
    start('crypt', [], { oldHalls: { tomb: 'open' } });
    play('take gold');
    expect(facts().looted).toEqual(['tomb']);
    start('pit');
    play('take purse');
    expect(facts().looted).toEqual(['pile']);
    start('chapel');
    expect(said('take coin from the bowl')).toBe(said('take altar'));
  });

  it('lets you help yourself to the tomb once the skeleton has lost you', () => {
    untilSeed(
      seed => {
        start('crypt', ['crowbar'], {}, seed);
        play('pry tomb');
        play('cast invisibility');
      },
      () => facts().calm.includes('skeleton')
    );
    play('search tomb');
    expect(facts().looted).toEqual(['tomb']);
    expect(game.state.places.skeleton).toBe('crypt');
  });

  it('has a king who will talk to anyone with the spell for it', () => {
    start('crypt');
    const answer = said('cast speak with dead');
    start('crypt');
    expect(said('speak with dead')).toBe(answer);
    expect(answer.toLowerCase()).toContain('north');
  });

  it('has niches worth searching, apart from the tomb', () => {
    start('crypt');
    expect(said('x niches')).not.toBe(said('x tomb'));
    expect(halls().vaultDoor).toBe(false);
    for (const how of ['search', 'search niches', 'search the walls', 'search the east wall']) {
      start('crypt');
      play(how);
      expect(halls().vaultDoor, how).toBe(false);
    }
    for (const how of ['search north wall', 'search the north niches', 'search deeper niche', 'search. north wall', 'cast find traps', 'cast passwall']) {
      start('crypt', [], { calm: ['skeleton'] });
      play(`${how}. n`);
      expect(game.state.room, how).toBe('vault');
    }
    start('crypt', ['pole']);
    play('prod niches');
    expect(halls().vaultDoor).toBe(true);
    start('crypt');
    play('search tomb');
    expect(halls().vaultDoor).toBe(false);
  });

  it('has a king who is past talking, until you have the spell for it', () => {
    start('crypt');
    expect(said('talk to the king')).toBe(said('talk'));
    expect(said('talk to the king')).not.toBe(said('cast speak with dead'));

    // once he's up, he's the one you mean
    start('crypt', ['crowbar'], { calm: ['skeleton'] });
    play('open tomb');
    play('attack the king');
    expect(facts().calm).toEqual([]);
  });

  it('has a king who gets up when you find his gold, unless you asked', () => {
    start('crypt');
    play('search north wall');
    expect(halls()).toMatchObject({ vaultDoor: true, tomb: 'open' });
    expect(game.state.places.skeleton).toBe('crypt');
    expect(facts().hp).toBe(30);
    play('look');
    play('wait');
    fight('skeleton');

    for (const more of [{ calm: ['skeleton'] }, { oldHalls: { tomb: 'open' } }] satisfies SomeFacts[]) {
      start('crypt', [], more);
      play('search north wall. wait');
      expect(halls().vaultDoor).toBe(true);
      expect(game.state.places.skeleton).toBeUndefined();
    }

    start('crypt', ['crowbar']);
    play('open tomb');
    play('cast speak with dead. search tomb');
    expect(facts()).toMatchObject({ hp: 30, looted: ['tomb'] });
  });

  it('has a coffer with a needle in the lock', () => {
    start('vault');
    play('open coffer');
    expect(halls().coffer).toBe('safe');
    expect(facts().hp).toBeLessThan(30);
    play('open coffer');
    expect(facts().looted).toEqual(['coffer']);

    for (const how of ['search', 'search coffer', 'cast knock']) {
      start('vault');
      play(`${how}. open coffer`);
      expect(facts(), how).toMatchObject({ hp: 30, looted: ['coffer'] });
    }
  });

  it('has a hint for anyone with chalk', () => {
    start('chapel', ['chalk']);
    expect(said('x inscription')).not.toContain('NORTH');
    for (const how of ['use chalk on inscription', 'use chalk', 'rub chalk on inscription', 'rub the letters with chalk', 'rub inscription']) {
      expect(said(how), how).toContain('NORTH');
    }
    play('drop chalk');
    for (const how of ['use chalk', 'rub chalk on inscription', 'rub inscription']) {
      expect(said(how), how).not.toContain('NORTH');
    }
    expect(said('cast comprehend languages')).toContain('NORTH');
  });

  it('lets you hear what is in the room', () => {
    const heard = (room: RoomId, more: SomeFacts = {}) => {
      start(room, [], more);
      return said('listen');
    };
    expect(heard('garden')).toContain('snoring');
    expect(heard('garden', { oldHalls: { basilisk: 'awake' } })).not.toContain('snoring');
    expect(heard('guardroom')).toContain('dice');
    for (const room of ['stream', 'cave', 'camp', 'hollow'] as const) {
      expect(heard(room), room).toContain('running water');
    }
  });

  it('lets you hear what is next door', () => {
    start('crossing');
    expect(said('listen')).toContain('east');
    start('corridor', [], { oldHalls: { cube: 'dead' } });
    expect(said('listen')).toContain('snoring');
  });
});
