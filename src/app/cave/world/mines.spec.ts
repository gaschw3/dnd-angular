import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState, readState } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveIds, Facts, RoomId, ThingId, WANDERERS, MinesFacts } from './ids';
import { METAL } from './monsters';
import { LIFT_BUTTONS } from './mines';
import { NO_PAST } from './past';

type SomeFacts = Partial<Omit<Facts, 'mines'>> & { mines?: Partial<MinesFacts> };

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
const spells = toSpellbook(JSON.parse(readFileSync(file, 'utf8')).spell.map((spell: any) => normalizeSpell(spell)));

describe('the mines', () => {
  let game: Game<CaveIds>;
  const play = (commands: string) => game.play(commands);
  const facts = () => game.state.facts;
  const mines = () => facts().mines;
  const isGone = (thing: ThingId) => game.state.places[thing] === 'nowhere';

  // drops you in a room with the torch lit, carrying what you like, with nothing wandering in
  function start(room: RoomId, carrying: ThingId[] = [], { mines, ...more }: SomeFacts = {}, seed = 1): void {
    const state = { ...newState(CAVE, seed), room, lit: true };
    carrying.forEach(thing => (state.places[thing] = 'carried'));
    WANDERERS.forEach(id => (state.places[id] = 'carvings'));
    Object.assign(state.facts, more);
    Object.assign(state.facts.mines, mines);
    game = new Game(CAVE, state, spells);
  }

  // one seed after another, until it comes out the way that's wanted
  function untilSeed(setUp: (seed: number) => void, wanted: () => boolean): void {
    for (let seed = 1; seed <= 200; seed++) {
      setUp(seed);
      if (wanted()) {
        return;
      }
    }
    throw new Error('never happened in 200 tries');
  }

  function fight(target: 'armor' | 'smith' | 'rust' | 'troll' | 'watcher'): void {
    for (let round = 0; round < 80 && game.state.places[target] !== 'nowhere'; round++) {
      facts().hp = 30;
      play(`attack ${CAVE.things[target].words[0]}`);
    }
    expect(game.state.places[target]).toBe('nowhere');
  }

  beforeEach(() => start('pillars'));

  it('is down the stairs from the storeroom', () => {
    start('storeroom');
    play('d');
    expect(game.state).toMatchObject({ room: 'pillars', feats: ['mines'] });
  });

  it('is not a place you remember after dying in it', () => {
    const remembers = (died: boolean, seen: RoomId[]) => {
      start('storeroom');
      Object.assign(game.state, { seen, past: { ...NO_PAST, died } });
      return !play('d').lines.some(({ text }) => /memory/.test(text));
    };
    expect(remembers(true, ['pillars'])).toBe(false);
    expect(remembers(true, [])).toBe(true);
    expect(remembers(false, ['pillars'])).toBe(true);
  });

  it('can be walked by whatever the way on is called', () => {
    for (const [from, how, room] of [
      ['quietHall', 'enter tunnel', 'pool'], ['quietHall', 'go through the tunnel', 'pool'], ['pit', 'crawl into the low tunnel', 'pool'],
      ['pool', 'enter the west tunnel', 'pit'], ['pool', 'go through the east tunnel', 'quietHall'], ['pit', 'enter crawlway', 'crypt'],
      ['pillars', 'climb the stairs', 'storeroom'], ['scrap', 'go through the door', 'records'], ['forge', 'follow the rails', 'dock'],
      ['forge', 'walk across the bridge', 'bridge'], ['engineRoom', 'climb steps', 'bridge']
    ] as const) {
      start(from, ['ring'], { mines: { ring: 'found' } });
      play(how);
      expect(game.state.room, how).toBe(room);
    }
    // with two of them, it asks
    start('pool', ['ring'], { mines: { ring: 'found' } });
    play('enter tunnel');
    expect(game.state.room).toBe('pool');
    play('west');
    expect(game.state.room).toBe('pit');
  });

  it('lets you keep your torch and your spellbook', () => {
    for (const [room, how] of [
      ['pillars', 'throw torch'], ['pillars', 'put torch down'], ['pillars', 'throw spellbook'], ['records', 'throw torch in well'], ['records', 'put spellbook in the well'],
      ['pool', 'put torch in pool'], ['pool', 'throw torch in the water'], ['pool', 'throw spellbook in pool'], ['forge', 'throw spellbook in forge'],
      ['forge', 'throw torch in forge'], ['forge', 'put torch in the forge'], ['scrap', 'give torch to monster']
    ] as const) {
      start(room, ['ring'], { mines: { ring: 'found' } });
      play(how);
      expect(game.view().carrying.slice(0, 2).join(), how).toMatch(/torch \(lit\).*spellbook/);
      expect(mines(), how).toMatchObject({ troll: 'asleep', watcher: 'asleep' });
    }
  });

  it('can be walked by what the signs say', () => {
    for (const [how, room] of [['go to the forge', 'forge'], ['enter armory', 'armory'], ['go scrap', 'scrap'], ['walk to the quiet hall', 'quietHall'], ['leave hall', 'pillars']] as const) {
      start('pillars');
      play(how);
      expect(game.state.room, how).toBe(room);
    }
    start('pillars');
    play('enter archway');
    play('forge');
    expect(game.state.room).toBe('forge');
  });

  describe('the rust monster', () => {
    it('only wants your metal', () => {
      start('scrap', ['rope', 'mirror']);
      play('wait. wait. wait');
      expect(facts().hp).toBe(30);
      for (const thing of METAL) {
        start('scrap', [thing]);
        for (let round = 0; round < 40 && game.state.places[thing] === 'carried'; round++) {
          play('wait');
        }
        expect(game.state.places[thing], thing).toBe('nowhere');
        play('wait. wait. wait');
        expect(facts().hp, thing).toBe(30);
      }
    });

    it('gives you a moment when you walk in with some', () => {
      for (let seed = 1; seed <= 20; seed++) {
        start('pillars', ['sword'], {}, seed);
        play('w. wait. wait. wait. wait');
        expect(game.state).toMatchObject({ room: 'scrap', places: { sword: 'carried' } });
      }
    });

    it('can be fed, in as many words as you like', () => {
      for (const how of [
        'give pipe to rust monster', 'feed pipe to the monster', 'feed the rust monster a pipe', 'feed rust monster with the bent pipe',
        'throw pipe at the rust monster', 'feed the monster. the pipe'
      ]) {
        start('scrap');
        play('take pipe');
        expect(game.state.places.pipe, how).toBe('carried');
        play(how);
        expect(mines().rust, how).toBe('friend');
        expect(game.state.places.pipe, how).toBe('nowhere');
      }
      // and there's always another pipe
      play('take pipe');
      expect(game.state.places.pipe).toBe('carried');
    });

    it('can be fed straight out of the heap', () => {
      for (const how of ['give bucket to monster', 'feed pipe to monster', 'feed the monster. a shovel', 'throw bucket at rust monster']) {
        start('scrap');
        play(how);
        expect(mines().rust, how).toBe('friend');
      }
    });

    it('turns its nose up at anything else', () => {
      start('scrap', ['rope', 'rations']);
      play('give rope to rust monster. throw rations at rust monster');
      expect(mines().rust).toBe('eating');
      expect(game.state.places.rations).not.toBe('nowhere');
    });

    it('follows you once it is fed, and clears out the armory', () => {
      start('scrap');
      play('take pipe. feed pipe to monster. e. e');
      expect(game.state).toMatchObject({ room: 'armory', places: { rust: 'armory', armor: 'nowhere' }, facts: { hp: 30, mines: { armor: 'dead', gate: 'shut' } } });
      play('wait');
      expect(mines()).toMatchObject({ gate: 'gone', rust: 'full' });
      play('e');
      expect(game.state).toMatchObject({ room: 'strongroom', places: { rust: 'armory' } });
    });

    it('leaves a friend alone, sword and all, until you hit it', () => {
      start('scrap', ['sword'], { mines: { rust: 'friend' } });
      play('wait. wait. wait. wait');
      expect(game.state.places.sword).toBe('carried');
      play('attack monster');
      expect(mines().rust === 'angry' || game.state.places.rust === 'nowhere').toBe(true);
      fight('rust');
    });

    it('can be petted without losing a hand', () => {
      start('scrap', [], { mines: { rust: 'friend' } });
      play('pet the monster. pat rust monster');
      expect(game.state).toMatchObject({ facts: { hp: 30, mines: { rust: 'friend' } } });
    });

    it('lives in a heap with something in it for you', () => {
      start('scrap');
      play('search');
      const { gold } = game.state;
      expect(gold).toBeGreaterThan(0);
      play('search heap. take all');
      expect(game.state.gold).toBe(gold);
    });
  });

  describe('the records room', () => {
    it('lets the troll sleep if you keep your hands to yourself', () => {
      start('records', ['rope']);
      play('look. x journal. read journal. x tomb. x well. x skeleton. listen. shout. open tomb. wait');
      expect(mines().troll).toBe('asleep');
    });

    it('has a troll for people who do not', () => {
      for (const how of ['touch skeleton', 'push skeleton', 'take skeleton', 'search skeleton', 'throw rope in the well', 'drop rope down well', 'cast thunderwave']) {
        start('records', ['rope']);
        play(how);
        expect(game.state, how).toMatchObject({ places: { troll: 'records' }, facts: { hp: 30, mines: { troll: 'climbing' } } });
        expect(game.state.places.rope, how).not.toBe('nowhere');
      }
    });

    it('gives you a turn to leave', () => {
      for (let seed = 1; seed <= 20; seed++) {
        start('records', [], {}, seed);
        play('touch skeleton');
        play('wait');
        expect(facts().hp).toBe(30);
        expect(mines().troll).toBe('awake');
      }
    });

    it('has thunder that hits whatever else is there, too', () => {
      start('records');
      game.state.places.zombie = 'records';
      play('cast thunderwave');
      expect(isGone('sitter')).toBe(true);
      expect(isGone('zombie') || facts().wounds.zombie).toBeTruthy();
    });

    it('has a troll that heals until it is burnt', () => {
      const awake = (more: Partial<MinesFacts> = {}, wound = 20) => {
        start('records', ['sword', 'oil'], { mines: { troll: 'awake', ...more }, wounds: { troll: wound } });
        game.state.places.troll = 'records';
      };
      awake();
      play('wait');
      expect(facts().wounds.troll).toBe(15);
      for (const how of ['throw oil at troll', 'burn troll with torch', 'attack troll with torch', 'cast burning hands at troll']) {
        awake({}, 1);
        play(how);
        expect(mines().burnt || isGone('troll'), how).toBe(true);
      }
      // a miss doesn't burn it
      const swings = Array.from({ length: 40 }, (_, seed) => {
        start('records', [], { mines: { troll: 'awake' } }, seed + 1);
        game.state.places.troll = 'records';
        play('attack troll with torch');
        expect(mines().burnt).toBe(!!facts().wounds.troll);
        return mines().burnt;
      });
      expect(new Set(swings).size).toBe(2);
      awake({ burnt: true });
      fight('troll');
      expect(game.state.feats).toContain('troll');
    });

    it('has a troll that cannot stand daylight', () => {
      start('armory', [], { mines: { troll: 'awake', armor: 'dead', gate: 'open' } });
      game.state.places.troll = 'armory';
      facts().hp = 100;
      play('e');
      expect(game.state).toMatchObject({ room: 'strongroom', places: { troll: 'strongroom' }, facts: { mines: { troll: 'stone' } } });
      const { hp } = facts();
      play('wait. wait. attack troll');
      expect(facts().hp).toBe(hp);

      start('records', [], { mines: { troll: 'awake' }, mana: 12 });
      game.state.places.troll = 'records';
      play('cast daylight');
      expect(mines().troll).toBe('stone');
    });
  });

  describe('the black pool', () => {
    it('puts your light out while the ring is there', () => {
      for (const from of ['quietHall', 'pit'] as const) {
        start(from);
        play(from === 'pit' ? 'e' : 'w');
        expect(game.state, from).toMatchObject({ room: 'pool', lit: false });
        for (const how of ['feel around', 'search', 'feel stones', 'touch the ground', 'grope around']) {
          start(from);
          play(from === 'pit' ? 'e' : 'w');
          play(how);
          expect(game.state.places.ring, how).toBe('carried');
        }
      }
      // and not after that
      play('light torch. e. w');
      expect(game.state).toMatchObject({ room: 'pool', lit: true });
    });

    it('puts out a Lamplighter\'s lantern, too', () => {
      start('quietHall', [], { oldHalls: { ...facts().oldHalls, lamplighter: 'hired' } });
      game.state.places.lamplighter = 'quietHall';
      play('w');
      expect(game.state).toMatchObject({ room: 'pool', lit: false, places: { lamplighter: 'pool' } });
      play('feel around');
      expect(game.state.places.ring).toBe('carried');
    });

    it('leaves the ring on your body if you die with it', () => {
      start('quietHall');
      game.state.past = { ...NO_PAST, body: { room: 'crypt', gold: 0, things: ['ring'], stone: false }, died: true };
      play('w. feel around');
      expect(game.state).toMatchObject({ lit: true, facts: { mines: { ring: 'lost' } } });
    });

    it('has a ring that comes on and off', () => {
      for (const on of ['wear ring', 'put on the ring', 'put ring on', 'use ring', 'don the ring']) {
        for (const off of ['take off ring', 'take the ring off', 'remove ring', 'drop ring']) {
          start('forge', ['ring'], { mines: { ring: 'found' } });
          play(on);
          expect(mines().ring, on).toBe('worn');
          play(off);
          expect(mines().ring, off).toBe('found');
        }
      }
    });

    it('has a ring that hides you, as long as you behave', () => {
      const taken = (ring: MinesFacts['ring'], command: string) =>
        Array.from({ length: 60 }, (_, seed) => {
          start('forge', ['ring'], { mines: { ring } }, seed + 1);
          game.state.places.zombie = 'forge';
          play(command);
          return 30 - facts().hp;
        }).reduce((sum, damage) => sum + damage, 0);
      expect(taken('found', 'wait')).toBeGreaterThan(0);
      expect(taken('worn', 'wait')).toBe(0);
      expect(taken('worn', 'attack zombie')).toBeGreaterThan(0);
    });

    it('has a ring that anything looking for you mentions', () => {
      start('forge', ['ring'], { mines: { ring: 'worn' }, hp: 10 });
      game.state.places.zombie = 'forge';
      const said = play('rest').lines.map(({ text }) => text).join(' ');
      expect(facts().hp).toBe(10);
      expect(said).not.toMatch(/trying to kill/);
    });

    it('has something in the water, for people who bother it', () => {
      for (const how of ['throw stone in the water', 'throw rope in the pool', 'wade in. wade in', 'swim. swim', 'jump in the water. enter pool']) {
        start('pool', ['rope', 'ring'], { mines: { ring: 'found' } });
        play(how);
        expect(mines().watcher, how).toBe('awake');
        expect(isGone('rope'), how).toBe(false);
        play('e');
        expect(game.state.room, how).toBe('pool');
      }
      start('pool', ['ring'], { mines: { ring: 'found' } });
      play('look. x water. x boat. take bones. wait. wade in');
      expect(mines().watcher).toBe('asleep');
    });

    it('lets go of you one way or another', () => {
      start('pool', ['sword', 'ring'], { mines: { ring: 'found', watcher: 'awake' } });
      game.state.places.watcher = 'pool';
      play('cast misty step');
      expect(isGone('watcher')).toBe(true);
      start('pool', ['sword', 'ring'], { mines: { ring: 'found', watcher: 'awake' } });
      game.state.places.watcher = 'pool';
      fight('watcher');
      play('e');
      expect(game.state.room).toBe('quietHall');
    });
  });

  describe('the armory', () => {
    it('is quiet until you touch something', () => {
      start('armory');
      play('look. x armor. x gate. x shirt. wait. wait. w. e');
      expect(mines().armor).toBe('standing');
      for (const how of ['take shirt', 'put on the mithral shirt', 'open gate', 'e', 'wear armor', 'attack armor', 'bend bars', 'cast fire bolt at armor']) {
        start('armory');
        expect(play(how).leave, how).toBeUndefined();
        expect(mines().armor, how).toBe('awake');
      }
    });

    it('keeps you from the strongroom until the armor is dealt with', () => {
      start('armory', ['key'], { mines: { armor: 'awake' } });
      for (const how of ['unlock gate', 'e']) {
        facts().hp = 30;
        expect(play(how).leave, how).toBeUndefined();
        expect(game.state).toMatchObject({ room: 'armory', facts: { mines: { gate: 'shut' } } });
      }
    });

    it('has a key for whoever wins', () => {
      for (const how of ['open gate', 'unlock gate with key', 'use key', 'use key on gate']) {
        start('armory', ['sword']);
        fight('armor');
        expect(game.state).toMatchObject({ places: { key: 'armory' }, facts: { mines: { armor: 'dead' } } });
        play(`take key. ${how}. e`);
        expect(game.state.room, how).toBe('strongroom');
      }
    });

    it('has armor that needs its magic', () => {
      start('armory');
      play('cast dispel magic at armor');
      expect(game.state).toMatchObject({ places: { armor: 'nowhere', key: 'armory' }, facts: { hp: 30 } });

      start('armory', [], { mines: { armor: 'awake' }, mana: 12 });
      facts().antimagicUntil = game.state.turns + 4;
      play('open gate');
      expect(facts().hp).toBe(30);
    });

    it('has a gate with more than one way through', () => {
      const dead = { mines: { armor: 'dead' as const } };
      for (const how of ['cast knock', 'cast acid splash at gate']) {
        start('armory', [], dead);
        play(`${how}. e`);
        expect(game.state.room, how).toBe('strongroom');
      }
      for (const how of ['open gate', 'lift gate', 'bend bars', 'force the gate', 'pull bars']) {
        start('armory', [], dead);
        for (let round = 0; round < 200 && mines().gate === 'shut'; round++) {
          play(how);
        }
        expect(mines().gate, how).toBe('open');
      }
      // a crowbar helps
      const opened = (carrying: ThingId[]) =>
        Array.from({ length: 60 }, (_, seed) => {
          start('armory', carrying, dead, seed + 1);
          play('open gate');
          return mines().gate === 'open';
        }).filter(Boolean).length;
      expect(opened(['crowbar'])).toBeGreaterThan(opened([]));
    });

    it('has a mithral shirt that keeps you alive', () => {
      const taken = (carrying: ThingId[]) =>
        Array.from({ length: 300 }, (_, seed) => {
          start('armory', carrying, { mines: { armor: 'awake' } }, seed + 1);
          play('wait');
          return 30 - facts().hp;
        }).reduce((sum, damage) => sum + damage, 0);
      expect(taken(['shirt'])).toBeLessThan(taken([]));
    });
  });

  describe('the strongroom', () => {
    it('has a lift that goes where the button says', () => {
      for (const [label, filters] of Object.entries(LIFT_BUTTONS)) {
        for (const how of [`press ${label}`, `push the ${label} button`, `enter lift. ${label}`, `up. ${label}`, `use lift. ${label}`]) {
          start('strongroom');
          const turns = how.split('. ').map(play);
          expect(turns.at(-1)!.leave, how).toEqual({ to: 'items', done: true, filters });
        }
      }
    });

    it('does not take a crowbar for a finger', () => {
      start('strongroom', ['crowbar']);
      expect(play('use crowbar on lift. use crowbar on the legendary button').leave).toBeUndefined();
    });

    it('has gold for the taking', () => {
      start('strongroom');
      play('take gold. take ingot');
      expect(facts().looted).toEqual(['ingot']);
    });

    it('keeps the secret spells secret', () => {
      const secret = new Map([...spells].map(([id, spell]) => [id, { ...spell, hidden: id !== 'light' }]));
      for (let seed = 1; seed <= 20; seed++) {
        for (const how of ['wave wand', 'cast wish']) {
          start('strongroom', ['wand'], {}, seed);
          game.learn(secret);
          expect(play(how).cast, how).toBe('light');
        }
      }
    });

    it('has a wand that casts anything, a few times, for free', () => {
      const cast = new Set<string | undefined>();
      for (let seed = 1; seed <= 12; seed++) {
        start('strongroom', ['wand'], { mana: 0 }, seed);
        const turn = play('wave wand');
        // unless that was the end of you
        if (!turn.over) {
          expect(facts().mana).toBe(0);
          expect(mines().charges).toBe(2);
        }
        cast.add(turn.cast);
      }
      expect(cast.size).toBeGreaterThan(6);

      start('strongroom', ['wand'], { mines: { charges: 0 } });
      expect(play('use wand').cast).toBeUndefined();
    });
  });

  describe('the quiet hall', () => {
    const isOpen = () => mines().riddle === 'solved';

    it('has a door with a riddle on it', () => {
      for (const how of ['s', 'open door', 'knock on the door', 'talk to door', 'push door', 'say hello to the door', 'x door', 'read the writing']) {
        start('quietHall');
        play(how);
        expect(game.state.room, how).toBe('quietHall');
        expect(mines().riddle, how).toBe('asked');
      }
    });

    it('wants no answer at all', () => {
      for (const how of ['', 'wait', 'z', 'listen', 'pray', 'say nothing', 'nothing', 'be quiet', 'stay silent']) {
        start('quietHall');
        play('s');
        play(how);
        expect(isOpen(), how || 'enter').toBe(true);
        expect(play('s').leave).toEqual({ to: 'koan', done: true });
      }
    });

    it('is not fooled by any other answer, however it is put', () => {
      start('quietHall');
      play('open door');
      for (const how of ['silence', 'a promise', 'say silence', 'answer silence', 'friend', 'say a secret']) {
        play(how);
        expect(isOpen(), how).toBe(false);
        // and it's still waiting
        expect(game.takesSilence(), how).toBe(true);
      }
      play('');
      expect(isOpen()).toBe(true);
    });

    it('waits while you look around, or go for a walk', () => {
      for (const how of ['x figures', 'x door. look. i', 'search figures', 'x figres', 'n. s']) {
        start('quietHall');
        play('open door');
        play(how);
        play('');
        expect(isOpen(), how).toBe(true);
        expect(game.takesSilence(), how).toBe(false);
      }
    });

    it('does nothing for people who are quiet before they have read it', () => {
      start('quietHall');
      play('');
      play('wait. listen. say hello. x figures. wait');
      expect(isOpen()).toBe(false);
    });

    it('has writing on it for whoever brings a moon', () => {
      for (const [spell, reads] of [['moonbeam', true], ['see invisibility', true], ['guiding bolt', false]] as const) {
        start('quietHall');
        play(`cast ${spell}`);
        expect(mines().letters, spell).toBe(reads);
        expect(isOpen(), spell).toBe(false);
      }
      // an open door is no easier to read
      start('quietHall');
      play('open door. wait');
      const unread = play('x writing').lines;
      play('cast moonbeam');
      expect(mines().letters).toBe(true);
      expect(play('x writing').lines).not.toEqual(unread);
    });

    it('can be opened with the right spell, but not with Knock', () => {
      for (const [spell, opens] of [['silence', true], ['passwall', true], ['knock', false], ['arcane key', false]] as const) {
        start('quietHall');
        play(`cast ${spell}`);
        expect(isOpen(), spell).toBe(opens);
      }
    });
  });

  describe('the forge', () => {
    it('takes a flame and some air to get going', () => {
      for (const how of ['light forge', 'light the coals with torch', 'use torch on forge', 'throw torch in forge', 'set fire to the forge', 'cast fire bolt', 'cast produce flame at forge']) {
        start('forge');
        play('pump bellows');
        expect(mines().forge, how).toBe('cold');
        play(how);
        expect(mines().forge, how).toBe('lit');
        play('pump bellows');
        expect(game.state, how).toMatchObject({ places: {}, facts: { mines: { forge: 'roaring', smith: 'working' } } });
      }
      for (const how of ['use bellows', 'push bellows', 'work bellows', 'stoke forge', 'stoke the coals', 'cast gust of wind']) {
        start('forge', [], { mines: { forge: 'lit' } });
        play(how);
        expect(mines().forge, how).toBe('roaring');
      }
    });

    it('needs more than the light of a spell', () => {
      start('forge', [], { lightFrom: 'spell' });
      play('light forge');
      expect(mines().forge).toBe('cold');
    });

    it('goes up all at once with a flask of oil', () => {
      for (const how of ['throw oil on the coals', 'pour oil on forge', 'use oil on forge', 'put oil in the forge']) {
        start('forge', ['oil']);
        play(how);
        expect(mines().forge, how).toBe('roaring');
        expect(game.state.places.oil, how).toBe('nowhere');
      }
    });

    it('has a smith who will mend your sword', () => {
      for (const how of ['talk to dwarf. yes', 'pay dwarf', 'give sword to dwarf', 'fix sword', 'ask dwarf to fix the sword. yes', 'give 10 gold to dwarf']) {
        start('forge', ['sword'], { mines: { forge: 'roaring', smith: 'working' } });
        game.state.gold = 9;
        how.split('. ').forEach(play);
        expect(mines().sword, how).toBe('notched');
        game.state.gold = 10;
        how.split('. ').forEach(play);
        expect(game.state, how).toMatchObject({ gold: 0, places: { sword: 'carried' }, facts: { mines: { sword: 'sharp' } } });
      }
      expect(game.view().carrying.join()).toContain('sharp');
      // once is enough
      game.state.gold = 10;
      play('pay dwarf');
      expect(game.state.gold).toBe(10);
    });

    it('sends you home with a sword that is still sharp, and a wand that is still spent', () => {
      start('forge', ['sword', 'wand', 'pole'], { mines: { sword: 'sharp', charges: 1 }, poleFeet: 5, hp: 1 });
      game.state.places.cube = 'forge';
      Object.assign(facts().oldHalls, { cube: 'loose' });
      for (let round = 0; round < 60 && !game.state.past.body; round++) {
        play('wait');
      }
      expect(game.state.past.body?.things).toContain('sword');
      // and through a save and back
      game = new Game(CAVE, { ...readState(CAVE, JSON.parse(JSON.stringify(game.state)))!, room: 'forge', lit: true }, spells);
      play('loot body');
      expect(game.state).toMatchObject({ places: { sword: 'carried', wand: 'carried' }, facts: { poleFeet: 5, mines: { sword: 'sharp', charges: 1 } } });
    });

    it('has a smith who is only stone until the forge is going', () => {
      start('forge', ['sword']);
      game.state.gold = 10;
      play('talk to dwarf. pay dwarf. give sword to dwarf. attack dwarf. take dwarf. pet dwarf. cast greater restoration at dwarf');
      expect(game.state).toMatchObject({ gold: 10, facts: { hp: 30, mines: { smith: 'still', sword: 'notched' } } });
    });

    it('has a smith who fights back', () => {
      start('forge', ['sword'], { mines: { forge: 'roaring', smith: 'working' } });
      play('wait. throw dwarf. toss the dwarf');
      expect(mines().smith).toBe('working');
      play('attack dwarf');
      expect(mines().smith === 'angry' || isGone('smith')).toBe(true);
      fight('smith');
    });

    it('makes a sword that knows where the goblin is', () => {
      const glows = (sword: MinesFacts['sword'], room: RoomId) => {
        start('forge', ['sword'], { mines: { sword } });
        game.state.places.goblin = room;
        play('wait');
        return mines().glowing;
      };
      expect(glows('sharp', 'dock')).toBe(true);
      expect(glows('sharp', 'forge')).toBe(true);
      expect(glows('sharp', 'landing')).toBe(false);
      expect(glows('notched', 'dock')).toBe(false);
    });

    it('is where to throw a ring', () => {
      for (const [forge, melts] of [['cold', false], ['lit', false], ['roaring', true]] as const) {
        for (const how of ['throw ring in the forge', 'put ring in forge', 'throw ring on the coals']) {
          start('forge', ['ring'], { mines: { forge, ring: 'worn' } });
          play(how);
          expect(isGone('ring'), `${forge}: ${how}`).toBe(melts);
        }
      }
    });

    it('makes for a better sword', () => {
      const dealt = (sword: MinesFacts['sword']) =>
        Array.from({ length: 200 }, (_, seed) => {
          start('landing', ['sword'], { oldHalls: { ...facts().oldHalls, cube: 'loose' }, mines: { sword } }, seed + 1);
          game.state.places.cube = 'landing';
          play('attack cube');
          return isGone('cube') ? 24 : facts().wounds.cube ?? 0;
        }).reduce((sum, damage) => sum + damage, 0);
      expect(dealt('sharp')).toBeGreaterThan(dealt('notched'));
    });

    it('is no place to climb into once it is lit', () => {
      start('forge');
      play('climb into the forge');
      expect(facts().hp).toBe(30);
      untilSeed(
        seed => {
          start('forge', [], { mines: { forge: 'lit' } }, seed);
          play('enter forge');
        },
        () => facts().hp < 30
      );
    });

    it('lets a spell catch everything else in the room, too', () => {
      start('forge');
      game.state.places.zombie = 'forge';
      play('cast fire bolt');
      expect(mines().forge).toBe('lit');
      expect(facts().wounds.zombie).toBeGreaterThan(0);
    });
  });

  it('lets you heal in the forge', () => {
    start('forge', [], { hp: 5 });
    play('cast cure wounds');
    expect(game.state.facts.hp).toBeGreaterThan(5);
    const { hp } = game.state.facts;
    play('cast cure wounds at dwarf');
    expect(game.state.facts.hp).toBe(hp);
  });

  describe('the loading dock', () => {
    it('has a cart that only goes when the forge is hot', () => {
      for (const how of ['enter cart', 'get in the cart', 'ride cart', 'climb into cart', 'sit in cart', 'use cart', 'release the brake']) {
        start('dock');
        expect(play(how).leave, how).toBeUndefined();
        start('dock', [], { mines: { forge: 'roaring' } });
        game.state.gold = 12;
        expect(play(how).leave, how).toEqual({ to: 'ironHowl', done: true });
        expect(game.state.past.best, how).toBe(12);
      }
    });

    it('has a tunnel that is too long to walk', () => {
      start('dock');
      play('e. enter tunnel. follow the tracks. go through the tunnel');
      expect(game.state.room).toBe('dock');
    });

    it('has a crate worth opening', () => {
      start('dock');
      play('break crate');
      expect(facts().looted).toEqual(['crate']);
    });
  });

  it('can be played from the stairs to the cart', () => {
    start('storeroom', ['oil']);
    play('d. n. throw oil on forge');
    play('e. open crate');
    const haul = game.state.gold;
    expect(play('enter cart').leave).toEqual({ to: 'ironHowl', done: true });
    expect(haul).toBeGreaterThan(0);
    expect(game.state.past.best).toBe(haul);
  });
});
