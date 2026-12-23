import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState, readState } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { Body, CaveIds, Facts, GEAR, OldHallsFacts, RoomId, ThingId, VEINS_ROOMS, VEINS_WANDERERS, VeinsFacts, WANDERERS } from './ids';
import { NO_PAST } from './past';

type SomeFacts = Partial<Omit<Facts, 'veins' | 'oldHalls'>> & { veins?: Partial<VeinsFacts>; oldHalls?: Partial<OldHallsFacts> };

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
const spells = toSpellbook(JSON.parse(readFileSync(file, 'utf8')).spell.map((spell: any) => normalizeSpell(spell)));

describe('the Veins', () => {
  let game: Game<CaveIds>;
  const play = (commands: string) => game.play(commands);
  const facts = () => game.state.facts;
  const veins = () => facts().veins;
  const room = () => game.state.room;
  const place = (thing: ThingId) => game.state.places[thing];

  // drops you in a room with the torch lit, carrying what you like, with nothing wandering in
  function start(room: RoomId, carrying: ThingId[] = [], { veins, oldHalls, ...more }: SomeFacts = {}, seed = 1, body: Body | null = null): void {
    const state = { ...newState(CAVE, seed, { past: { ...NO_PAST, body, died: !!body } }), room, lit: true };
    carrying.forEach(thing => (state.places[thing] = 'carried'));
    [...WANDERERS, ...VEINS_WANDERERS].forEach(id => (state.places[id] = 'carvings'));
    Object.assign(state.facts, more);
    Object.assign(state.facts.veins, veins);
    Object.assign(state.facts.oldHalls, oldHalls);
    game = new Game(CAVE, state, spells);
  }

  // one seed after another, until it comes out the way that's wanted
  function untilSeed(setUp: (seed: number) => void, wanted: () => boolean): void {
    for (let seed = 1; seed <= 300; seed++) {
      setUp(seed);
      if (wanted()) {
        return;
      }
    }
    throw new Error('never happened in 300 tries');
  }

  const deadIn = (room: RoomId, more: Partial<Body> = {}): Body => ({ room, gold: 7, things: ['sword'], stone: false, ...more });

  beforeEach(() => start('arch'));

  it('is down the steps from the spell engine', () => {
    for (const how of ['d', 'go down the steps', 'climb down']) {
      start('engineRoom');
      play(how);
      expect(game.state, how).toMatchObject({ room: 'arch', feats: ['veins'] });
    }
    play('climb steps');
    expect(room()).toBe('engineRoom');
  });

  it('can be walked by whatever the way on is called', () => {
    for (const [from, how, to] of [
      ['arch', 'go through the arch', 'river'], ['river', 'enter arch', 'arch'], ['shore', 'go to the lanterns', 'market'], ['shore', 'enter the glowing tunnel', 'glass'],
      ['shore', 'go to the trees', 'orchard'], ['market', 'go to the beach', 'shore'], ['orchard', 'follow the rows', 'roots'], ['loom', 'enter crack', 'squeeze'],
      ['squeeze', 'enter hole', 'boiling'], ['squeeze', 'climb into the hole', 'boiling'], ['boiling', 'enter hole', 'squeeze'], ['loom', 'enter doorway', 'nest'],
      ['river', 'cross river', 'shore'], ['river', 'get in the boat', 'shore'], ['shore', 'board the boat', 'river']
    ] as const) {
      start(from, [], { veins: { arch: 'open', ferry: 'paid', archaean: 'aside', door: true } });
      if (from === 'shore') {
        game.state.places.ferryman = 'shore';
      }
      play(how);
      expect(room(), how).toBe(to);
    }
  });

  describe('the arch', () => {
    it('takes one thing, and keeps it at the bottom', () => {
      for (const how of ['give sword to hands', 'put sword in the hands', 'drop sword', 'abandon sword', 'leave the sword', 'throw sword', 'give sword', 'offer sword to the stone hands']) {
        start('arch', ['sword', 'rope']);
        play('n');
        expect(room(), how).toBe('arch');
        play(how);
        expect(place('sword'), how).toBe('nest');
        expect(place('rope'), how).toBe('carried');
        play('n');
        expect(room(), how).toBe('river');
      }
    });

    it('lets you by if you have nothing it wants, but only that once', () => {
      play('n');
      expect(room()).toBe('river');
      play('s');
      game.state.places.rope = 'carried';
      play('n');
      expect(room()).toBe('arch');
    });

    it('never takes your torch, your spellbook or your gold', () => {
      start('arch', ['rope']);
      game.state.gold = 20;
      play('give torch to hands. give spellbook to hands. drop torch. give 5 gp to hands. pay hands');
      expect(veins().arch).toBe('shut');
      expect(game.state.gold).toBe(20);
      expect(game.view().carrying.slice(0, 2).join()).toMatch(/torch.*spellbook/);
    });

    it('can be opened with magic', () => {
      for (const spell of ['knock', 'dispel magic', 'misty step']) {
        start('arch', ['rope']);
        play(`cast ${spell}. n`);
        expect(room(), spell).not.toBe('arch');
        expect(place('rope'), spell).toBe('carried');
      }
    });
  });

  describe('the river', () => {
    it('costs 5 gp, both ways', () => {
      start('river');
      game.state.gold = 12;
      play('n');
      expect(room()).toBe('river');
      play('yes. n');
      expect(game.state).toMatchObject({ room: 'shore', gold: 7 });
      play('s');
      expect(game.state).toMatchObject({ room: 'river', gold: 7 });
    });

    it('costs nothing for a drink', () => {
      for (const paid of [false, true]) {
        start('river', ['bottle']);
        game.state.gold = 5;
        play(`${paid ? 'pay ferryman. ' : ''}give bottle to ferryman. n`);
        expect(game.state, String(paid)).toMatchObject({ room: 'shore', gold: 5, places: { bottle: 'nowhere' } });
      }
    });

    it('has that drink in the loading dock', () => {
      start('dock');
      const [, found, bottle] = play('look. open crate').lines.slice(-3).map(line => line.text);
      expect(place('bottle')).toBe('dock');
      expect(`${found} ${bottle}`).toMatch(/crate.*bottle/);
      play('take bottle. drink bottle. open crate');
      expect(place('bottle')).toBe('nowhere');
    });

    it('never mixes up the bottle and the red potion', () => {
      start('dock', ['potion']);
      play('open crate. take bottle');
      expect(place('bottle')).toBe('carried');
      game.state.room = 'river';
      play('give bottle to ferryman');
      expect(place('bottle')).toBe('nowhere');
      expect(place('potion')).toBe('carried');
      // and with only the one, that's what you mean
      facts().hp = 5;
      play('drink bottle');
      expect(place('potion')).toBe('nowhere');
    });

    it('can be swum, for a price, and a rope makes it easy', () => {
      start('river');
      play('swim');
      expect(game.state).toMatchObject({ room: 'shore', lit: false });
      expect(facts().hp).toBeLessThan(30);
      for (const how of ['swim', 'use rope', 'tie rope to post', 'wade across']) {
        start('river', ['rope']);
        play(how);
        expect(game.state, how).toMatchObject({ room: 'shore', lit: true });
        expect(facts().hp, how).toBe(30);
      }
    });

    it('can be crossed with magic', () => {
      for (const spell of ['fly', 'spider climb', 'misty step', 'shape water', 'water breathing', 'ray of frost']) {
        start('river');
        play(`cast ${spell}`);
        expect(room(), spell).toBe('shore');
      }
      // but not in the middle of a fight
      start('river');
      game.state.places.crawler = 'river';
      play('cast ray of frost');
      expect(room()).toBe('river');
    });
  });

  describe('the shore', () => {
    it('has you on it, if your body is still somewhere', () => {
      start('river', [], { veins: { ferry: 'paid' } }, 1, deadIn('vault'));
      play('n');
      expect(place('double')).toBe('shore');
      expect(play('talk to me').lines[0].text).toContain('Vault');
      start('river', [], { veins: { ferry: 'paid' } });
      play('n');
      expect(place('double')).toBe('nowhere');
    });

    const withShade = () => {
      start('river', [], { veins: { ferry: 'paid' }, oldHalls: { lamplighter: 'dead' } });
      game.state.places.lamplighter = 'nowhere';
      play('n');
    };

    it('gives the Lamplighter back if you never look', () => {
      withShade();
      play('talk to lamplighter');
      play('s. s');
      expect(place('follower')).toBe('arch');
      play('look. map. u');
      expect(facts().oldHalls.lamplighter).toBe('hired');
      expect(place('lamplighter')).toBe('engineRoom');
      expect(game.state.feats).toContain('shade');
      play('u');
      expect(place('lamplighter')).toBe('bridge');
    });

    it('keeps the Lamplighter if you do', () => {
      for (const how of ['look back', 'look behind me', 'x lamplighter', 'turn around']) {
        withShade();
        play('talk to lamplighter. s');
        play(how);
        play('s. u');
        expect(facts().oldHalls.lamplighter, how).toBe('dead');
        expect(veins().follower, how).toBe('lost');
      }
    });

    it('gives the Lamplighter back for a big enough spell', () => {
      withShade();
      play('cast speak with dead at lamplighter');
      expect(facts().oldHalls.lamplighter).toBe('dead');
      play('cast revivify at lamplighter');
      expect(place('lamplighter')).toBe('shore');
    });

    it('has nobody to lead if nobody died', () => {
      start('river', [], { veins: { ferry: 'paid' } });
      play('n');
      expect(place('follower')).toBeUndefined();
      const alone = play('look back').lines;
      expect(alone).toHaveLength(1);
      game.state.places.crawler = 'shore';
      expect(play('look back').lines).not.toEqual(alone);
    });

    it('has the dead crowd in on you if you stay', () => {
      const linger = (turns: number) => Array.from({ length: turns }, () => play('wait'));
      start('shore');
      linger(3);
      expect(facts()).toMatchObject({ hp: 30, drained: 0 });
      linger(2);
      expect(facts().drained).toBeGreaterThan(1);
      expect(facts().hp).toBe(30 - facts().drained);
      // they lose track of you if you leave
      const { drained } = facts();
      play('e. w');
      linger(2);
      expect(facts().drained).toBe(drained);
      const over = linger(40).some(turn => turn.over);
      expect(over).toBe(true);
    });

    it('has ways to keep the dead off', () => {
      for (const how of ['cast sacred flame', 'cast guiding bolt at the gray people']) {
        start('shore');
        play('wait. wait. wait');
        play(how);
        play('wait. wait');
        expect(facts().drained, how).toBe(0);
      }
      start('shore', ['ring'], { mines: { ...CAVE.facts.mines, ring: 'worn' } });
      for (let turn = 0; turn < 10; turn++) {
        play('wait');
      }
      expect(facts().drained).toBe(0);
      start('shore');
      play('cast speak with dead');
      expect(facts().drained).toBe(0);
      play('wait');
      expect(facts().drained).toBeGreaterThan(0);
    });
  });

  describe('level drain', () => {
    it('only comes back with a greater restoration', () => {
      const drained = (more: SomeFacts = {}) => start('loom', [], { hp: 5, drained: 12, ...more });
      for (const how of ['cast cure wounds', 'cast heal', 'cast lesser restoration']) {
        drained();
        play(how);
        expect(facts().hp, how).toBeLessThanOrEqual(18);
        expect(facts().drained, how).toBe(12);
      }
      drained({ veins: { fruit: 'eaten' } });
      game.state.places.threads = 'loom';
      play('cast greater restoration');
      expect(facts().drained).toBe(0);
      expect(veins().fruit).toBe('whole');
      expect(facts().hp).toBeGreaterThan(5);
      drained();
      play('cast greater restoration');
      expect(facts().drained).toBe(0);
      expect(facts().hp).toBeGreaterThan(5);
    });

    it('is hinted at by whatever cannot fix it', () => {
      const reply = (room: RoomId, how: string, drained: number) => {
        start(room, [], { hp: 30 - drained, drained });
        game.state.gold = 20;
        return play(how).lines[0].text;
      };
      for (const [room, how] of [['chapel', 'pay altar'], ['loom', 'cast cure wounds']] as const) {
        expect(reply(room, how, 12), how).not.toBe(reply(room, how, 0));
      }
    });

    it('counts as rested at what you have left', () => {
      start('market', [], { hp: 5, drained: 12 });
      play('sit on the bench');
      expect(facts()).toMatchObject({ hp: 18, mana: 12 });
      expect(game.view().vitals).toMatchObject({ full: false, low: true });
    });

    it('is what your shadow does', () => {
      untilSeed(
        seed => {
          start('orchard', [], { veins: { shadow: 'sold' } }, seed);
          game.state.places.shadow = 'orchard';
          play('wait');
        },
        () => facts().hp < 30
      );
      expect(facts().drained).toBe(30 - facts().hp);
    });
  });

  describe('what wanders in', () => {
    const meet = (id: ThingId, seed: number) => {
      start('orchard', [], {}, seed);
      game.state.places[id] = 'orchard';
      return play('wait').lines.length;
    };

    it('may stun you, if it is a crawler, but never twice in a row', () => {
      // time passing and its go. a stun is one more line, and one more go
      const longest = Math.max(...Array.from({ length: 300 }, (_, seed) => meet('crawler', seed + 1)));
      expect(longest).toBe(4);
    });

    it('says whose head it was, if the Lamplighter was in the way', () => {
      for (const id of ['darkmantle', 'shadow'] as const) {
        let said = '';
        untilSeed(
          seed => {
            start('orchard', [], { oldHalls: { lamplighter: 'hired' } }, seed);
            Object.assign(game.state.places, { [id]: 'orchard', lamplighter: 'orchard' });
            said = play('wait').lines.map(line => line.text).join(' ');
          },
          () => facts().oldHalls.lamplighter === 'dead'
        );
        expect(said, id).toContain('the Lamplighter\'s');
      }
    });

    it('puts out your light, if it is a darkmantle, and can be fought in the dark', () => {
      untilSeed(seed => meet('darkmantle', seed), () => !game.state.lit);
      for (let round = 0; round < 60 && place('darkmantle') === 'orchard'; round++) {
        facts().hp = 30;
        play('attack darkmantle');
        expect(game.state.lit).toBe(false);
      }
      expect(place('darkmantle')).toBe('nowhere');
      play('light torch');
      expect(game.state.lit).toBe(true);
    });
  });

  describe('the market', () => {
    beforeEach(() => {
      start('shore', ['rope']);
      game.state.gold = 12;
      play('w');
    });

    it('sells what you left in the pack', () => {
      expect(veins().stock).toEqual(GEAR.filter(thing => thing !== 'rope'));
      play('buy oil');
      expect(game.state).toMatchObject({ gold: 7, places: { oil: 'carried' } });
      play('take the pole');
      expect(game.state).toMatchObject({ gold: 2, places: { pole: 'carried' } });
      // hands full, and then no money
      play('buy chalk');
      expect(place('chalk')).toBe('market');
      play('drop rope. buy chalk');
      expect(game.state).toMatchObject({ gold: 2, places: { chalk: 'market' } });
      // what's yours stays yours
      play('take rope');
      expect(game.state).toMatchObject({ gold: 2, places: { rope: 'carried' } });
    });

    it('does not let you help yourself', () => {
      play('take all');
      play('eat rations. use chalk. throw oil at drow');
      expect(game.state.gold).toBe(12);
      expect(veins().stock).toHaveLength(GEAR.length - 1);
    });

    it('buys your name, and your best haul with it', () => {
      play('sell my name');
      expect(game.state.gold).toBe(37);
      play('sell name to the drow');
      expect(game.state.gold).toBe(37);
      game.state.room = 'cave';
      const { leave } = play('cast spider climb');
      expect(leave?.to).toBe('home');
      expect(game.state.past.best).toBe(0);
    });

    it('buys your shadow, which comes looking for you', () => {
      play('sell shadow');
      expect(game.state.gold).toBe(27);
      untilSeed(
        seed => {
          start('orchard', [], { veins: { shadow: 'sold' } }, seed);
          VEINS_WANDERERS.forEach(id => (game.state.places[id] = 'nowhere'));
          play('wait');
        },
        () => place('shadow') === 'orchard'
      );
      for (let round = 0; round < 60 && place('shadow') === 'orchard'; round++) {
        facts().hp = 30;
        play('attack shadow');
      }
      expect(veins().shadow).toBe('back');
    });

    it('sends the shadow before anything else, on any level', () => {
      for (const where of ['shore', 'pillars', 'hall'] as const) {
        const wanderers = [...WANDERERS, ...VEINS_WANDERERS];
        untilSeed(
          seed => {
            start(where, [], { veins: { shadow: 'sold' } }, seed);
            wanderers.forEach(id => (game.state.places[id] = 'nowhere'));
            play('wait');
          },
          () => wanderers.some(id => place(id) === where)
        );
        expect(place('shadow'), where).toBe(where);
      }
    });

    it('only buys your shadow once', () => {
      start('market', [], { veins: { shadow: 'back' } });
      play('sell shadow');
      expect(game.state.gold).toBe(0);
      expect(veins().shadow).toBe('back');
    });

    it('never sends the shadow after someone who still has it', () => {
      for (let seed = 1; seed <= 200; seed++) {
        start('shore', [], {}, seed);
        VEINS_WANDERERS.forEach(id => (game.state.places[id] = 'nowhere'));
        play('wait');
        expect(place('shadow')).toBe('nowhere');
      }
    });

    it('asks a question that takes any answer', () => {
      for (const answer of ['yes', 'no', 'not really', 'say yes', 'answer never']) {
        start('market', [], { veins: { talks: 1 } });
        play('talk to drow');
        const { lines } = play(answer);
        expect(veins().asked, answer).toBe(false);
        expect(lines, answer).toHaveLength(1);
      }
    });

    it('takes the Drow at their word', () => {
      for (const [how, gold] of [['sell name for 25 gold', 37], ['sell my shadow to the drow for 15 gold', 27], ['buy oil for 5 gold', 7]] as const) {
        start('shore', ['rope']);
        game.state.gold = 12;
        play('w');
        play(how);
        expect(game.state.gold, how).toBe(gold);
      }
    });

    it('has a bench', () => {
      facts().hp = 3;
      play('sit on the bench');
      expect(facts().hp).toBe(30);
    });
  });

  describe('the orchard', () => {
    beforeEach(() => {
      start('orchard', [], { hp: 4, mana: 1 });
      play('eat fruit');
    });

    it('heals you, and keeps you', () => {
      expect(facts()).toMatchObject({ hp: 30, mana: 12 });
      for (const [from, how] of [['cave', 'u'], ['quietHall', 's'], ['roots', 'u'], ['roots', 'climb roots'], ['hoard', 'u'], ['boiling', 'w'], ['boiling', 'swim'], ['strongroom', 'press rare'], ['roots', 'cast fly']] as const) {
        start(from, [], { veins: { fruit: 'eaten' } });
        game.state.places.threads = from;
        expect(play(how).leave, `${from}: ${how}`).toBeUndefined();
        expect(room(), `${from}: ${how}`).toBe(from);
        expect(facts().hp, `${from}: ${how}`).toBe(30);
      }
    });

    it('comes with you', () => {
      play('w');
      expect(place('threads')).toBe('shore');
    });

    it('can be burnt off or cured', () => {
      for (const how of ['burn threads', 'light threads with torch', 'cast fire bolt', 'cast remove curse', 'cast lesser restoration']) {
        start('shore', [], { veins: { fruit: 'eaten' } });
        game.state.places.threads = 'shore';
        play(how);
        expect(veins().fruit, how).toBe('whole');
        expect(place('threads'), how).toBe('nowhere');
      }
      // ordinary healing is just healing
      start('shore', [], { hp: 5, veins: { fruit: 'eaten' } });
      game.state.places.threads = 'shore';
      play('cast cure wounds');
      expect(veins().fruit).toBe('eaten');
      expect(facts().hp).toBeGreaterThan(5);
    });
  });

  describe('the Archaean', () => {
    it('moves for anything that rusts', () => {
      for (const how of ['drop sword', 'give sword to archaean', 'show sword to archaean', 'throw sword', 'throw sword at archaean', 'put sword down']) {
        start('glass', ['sword']);
        play('n');
        expect(room(), how).toBe('glass');
        play(how);
        expect(place('sword'), how).toBe('glass');
        play('take sword. n');
        expect(game.state, how).toMatchObject({ room: 'loom', places: { sword: 'carried' } });
      }
      start('glass', ['mirror']);
      play('drop mirror. n');
      expect(room()).toBe('glass');
    });

    it('moves for a coin', () => {
      start('glass');
      game.state.gold = 3;
      play('pay archaean. n');
      expect(game.state).toMatchObject({ room: 'loom', gold: 2 });
    });

    it('moves along by itself, but it is bad for you', () => {
      start('glass');
      for (let turn = 0; turn < 7; turn++) {
        play('wait');
      }
      expect(veins().archaean).toBe('aside');
      const { hp } = facts();
      expect(hp).toBeLessThan(30);
      expect(hp).toBeGreaterThan(10);
      play('wait. wait');
      expect(facts().hp).toBe(hp);
    });

    it('takes its time to talk, and then lets you by', () => {
      start('glass');
      play('talk to archaean');
      play('wait. wait');
      expect(play('yes').lines.length).toBeGreaterThan(0);
      play('wait');
      expect(veins().archaean).toBe('aside');
    });

    it('can be got past with magic', () => {
      for (const spell of ['misty step', 'enlarge reduce', 'shatter']) {
        start('glass');
        play(`cast ${spell}`);
        if (room() === 'glass') {
          play('n');
        }
        expect(room(), spell).toBe('loom');
      }
    });
  });

  describe('the machine', () => {
    const readAll = () => Array.from({ length: 9 }, () => play('read tape').lines[0].text);

    it('only prints what is true', () => {
      start('shore', [], { veins: { archaean: 'aside', toll: 'rope' } }, 1, deadIn('crypt'));
      game.state.gold = 13;
      game.state.places.rope = 'nest';
      play('n. n');
      const tape = readAll().join('\n');
      expect(tape).toContain('GO NORTH. GO NORTH. EXAMINE TAPE');
      expect(tape).toContain('GONE NORTH TWICE');
      expect(tape).toContain('CRYPT');
      expect(tape).toContain('COIL OF ROPE');
      expect(tape).toContain('13 GP');
      // walking into something isn't going anywhere
      start('glass');
      play('n');
      expect(veins().walked).toEqual({});
      expect(tape).not.toMatch(/NO NAME|FOLLOWED|CAME AFTER/);
    });

    it('gives away the door behind it, and so does looking', () => {
      start('loom');
      play('n');
      expect(room()).toBe('loom');
      readAll();
      expect(veins().door).toBe(true);
      play('n');
      expect(room()).toBe('nest');
      for (const how of ['search', 'search machine', 'look behind the machine', 'push machine', 'cast true seeing']) {
        start('loom');
        play(how);
        expect(veins().door, how).toBe(true);
        // and there's still something to learn from the tape
        expect(readAll().join()).not.toContain('NOT NOTICED');
        expect(game.state.feats, how).toContain('tape');
      }
    });

    it('has a crank that does things to you', () => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        start('loom', [], {}, seed);
        play('turn crank');
        seen.add(room() === 'loom' ? (facts().hp < 30 ? 'hurt' : 'nothing') : room());
      }
      expect([...seen].sort()).toEqual(['glass', 'hurt', 'nothing', 'squeeze']);
    });
  });

  describe('the hole', () => {
    it('only fits you', () => {
      start('squeeze', ['rope', 'shirt']);
      play('w');
      expect(room()).toBe('squeeze');
      // which only takes as long as there are things to drop
      const { turns } = game.state;
      play('drop all');
      expect(game.state.turns).toBe(turns + 2);
      play('w');
      expect(room()).toBe('boiling');
      play('e. take rope');
      expect(place('rope')).toBe('carried');
    });

    it('can be made bigger, or you smaller', () => {
      for (const how of ['dig', 'dig hole with pickaxe', 'cast stone shape', 'cast enlarge reduce', 'cast misty step']) {
        start('squeeze', ['pickaxe', 'rope']);
        play(how);
        if (room() === 'squeeze') {
          play('w');
        }
        expect(room(), how).toBe('boiling');
        expect(place('rope'), how).toBe('carried');
      }
    });

    it('does not fit the Lamplighter', () => {
      start('squeeze', [], { oldHalls: { lamplighter: 'hired' } });
      game.state.places.lamplighter = 'squeeze';
      play('w');
      expect(place('lamplighter')).toBe('squeeze');
      play('e. e');
      expect(place('lamplighter')).toBe('loom');
    });
  });

  describe('the boiling tunnel', () => {
    it("leads to Vama's Maw once you can stand it", () => {
      for (const how of ['cast ray of frost. w', 'cast shape water. swim', 'cast shield. w', 'cast fly', 'cast ray of frost. enter water']) {
        start('boiling');
        const { leave } = play(how);
        expect(leave, how).toMatchObject({ to: 'vamasMaw', done: true });
      }
    });

    it('warns you once, and then takes you at your word', () => {
      start('boiling');
      expect(play('w').leave).toBeUndefined();
      expect(facts().hp).toBeGreaterThan(25);
      untilSeed(seed => start('boiling', [], { veins: { scalded: true } }, seed), () => play('w').leave?.to === 'vamasMaw');
      start('boiling', [], { hp: 1, veins: { scalded: true } });
      expect(play('w')).toMatchObject({ over: true });
    });

    it('has a wall you should leave alone', () => {
      for (const how of ['attack wall', 'cast fire bolt at wall', 'wake the wall']) {
        start('boiling');
        play(how);
        expect(room(), how).toBe('squeeze');
        expect(facts().hp, how).toBeLessThan(30);
      }
    });
  });

  describe('the roots', () => {
    it('go up to the World Tree', () => {
      for (const how of ['u', 'climb roots', 'climb the roots', 'climb up', 'climb']) {
        start('roots', ['rope']);
        expect(play(how).leave, how).toMatchObject({ to: 'worldTree', done: true });
      }
      untilSeed(seed => start('roots', [], {}, seed), () => !play('u').leave && facts().hp < 30);
    });
  });

  describe('the hoard', () => {
    it('leads to the Hoard Builder, with the gold banked', () => {
      untilSeed(seed => start('hoard', [], {}, seed), () => play('take gold. climb the heap').leave?.to === 'hoardBuilder');
      expect(game.state.past.best).toBe(20);
    });

    it('turns you into a dragon if you hang on to it', () => {
      start('hoard', ['sword']);
      play('take gold. take gold. take gold');
      expect(place('scales')).toBe('hoard');
      play('w');
      expect(place('scales')).toBe('roots');
      let turns = 0;
      while (!play('wait').over) {
        expect(turns++).toBeLessThan(20);
      }
      expect(game.state.past.body).toMatchObject({ room: 'hoard', dragon: true, gold: 60, things: ['sword'] });
      expect(place('body')).toBe('hoard');
      // and it's still one after a reload
      expect(readState(CAVE, JSON.parse(JSON.stringify(game.state)))?.past.body?.dragon).toBe(true);
    });

    it('lets go of you if you let go of it, or break the curse', () => {
      for (const from of ['hoard', 'roots'] as const) {
        for (const [how, gold] of [['drop gold', 3], ['drop 20 gold', 3], ['drop 40 coins', 3], ['drop 20 gp', 3], ['leave gold', 3], ['put gold back', 3], ['put the gold back in the heap', 3], ['put down 20 gold', 3], ['leave 20 gp', 3], ['cast remove curse', 43]] as const) {
          start('hoard');
          game.state.gold = 3;
          play('take gold. take gold. wait');
          if (from === 'roots') {
            play('w');
          }
          play(how);
          expect(game.state.gold, `${from}: ${how}`).toBe(gold);
          expect(place('scales'), `${from}: ${how}`).toBe('nowhere');
          for (let turn = 0; turn < 20; turn++) {
            expect(play('wait').over).toBeUndefined();
          }
        }
      }
    });

    it('lets you drop it anywhere, even in the dark or next to other gold', () => {
      for (const where of ['stream', 'pit', 'storeroom', 'strongroom', 'orchard'] as const) {
        for (const lit of [true, false]) {
          start('hoard');
          play('take gold');
          Object.assign(game.state, { room: where, lit });
          game.state.places.scales = where;
          play('drop gold');
          expect(place('scales'), `${where}, ${lit}`).toBe('nowhere');
          expect(game.state.gold, `${where}, ${lit}`).toBe(0);
        }
      }
    });

    it('lets you change your mind right away', () => {
      start('hoard');
      play('take gold. w. drop gold');
      expect(game.state.gold).toBe(0);
      expect(veins().cursed).toBe(false);
    });

    it('has the last one of you asleep on it', () => {
      const withDragon = (carrying: ThingId[] = [], seed = 1) => start('hoard', carrying, {}, seed, deadIn('hoard', { dragon: true, gold: 60 }));
      const mines = { ...CAVE.facts.mines, ring: 'worn' as const };
      start('hoard', ['ring'], { mines }, 1, deadIn('hoard', { dragon: true, gold: 60 }));
      play('search dragon');
      expect(game.state).toMatchObject({ gold: 60, past: { body: null }, places: { sword: 'carried', body: 'nowhere' } });
      withDragon();
      play('attack dragon');
      expect(room()).toBe('roots');
      expect(facts().hp).toBeLessThan(30);
      untilSeed(seed => withDragon([], seed), () => (play('take things'), place('sword') === 'carried'));
      untilSeed(seed => withDragon([], seed), () => (play('take gold'), room() === 'roots' && game.state.gold === 0));
    });
  });

  describe('the nest', () => {
    const goIn = (carrying: ThingId[] = [], seed = 1) => {
      start('loom', carrying, { veins: { door: true, toll: 'rope' } }, seed);
      game.state.places.rope = 'nest';
      play('n');
    };

    it('puts out your light, and keeps it out', () => {
      goIn();
      expect(game.state).toMatchObject({ room: 'nest', lit: false });
      for (const how of ['light torch', 'cast light', 'cast daylight']) {
        goIn();
        play(how);
        expect(game.state.lit, how).toBe(false);
        expect(veins().grue, how).toBe('awake');
      }
    });

    it('gives back what the arch took, to anyone feeling around', () => {
      for (const how of ['feel', 'feel around', 'search', 'feel boots', 'take boot', 'take rope', 'search the nest']) {
        goIn();
        play(how);
        expect(place('rope'), how).toBe('carried');
        expect(game.state.feats, how).toContain('nest');
      }
      untilSeed(seed => goIn([], seed), () => (play('feel'), play('feel'), game.state.gold === 40));
    });

    it('is no place to stay once it wakes up', () => {
      goIn();
      play('attack grue');
      expect(veins().grue).toBe('awake');
      play('s');
      expect(room()).toBe('loom');
      goIn();
      play('attack grue');
      const { over } = play('feel');
      expect(over).toBe(true);
      expect(game.state.past.body).toBeNull();
      // and a light won't hold it off
      for (const how of ['light torch', 'cast light']) {
        goIn();
        play(how);
        expect(play(how).over, how).toBe(true);
      }
    });

    it('is safe enough while it sleeps', () => {
      goIn();
      for (let turn = 0; turn < 10; turn++) {
        expect(play('wait').over).toBeUndefined();
      }
    });

    it('is where the ring belongs', () => {
      for (const how of ['drop ring', 'give ring to grue', 'throw ring', 'throw ring at the grue']) {
        goIn(['ring']);
        play(how);
        expect(veins().grue, how).toBe('friend');
        expect(place('ring'), how).toBe('nowhere');
        play('light torch');
        expect(game.state.lit, how).toBe(false);
        play('s. wait. wait. wait. wait. wait');
        expect(room(), how).toBe('loom');
      }
    });

    it('keeps you company in the dark after that', () => {
      const said = (command: string) => play(command).lines[0].text;
      goIn(['ring']);
      play('drop ring');
      const purrs = said('pet grue');
      play('s');
      expect(room()).toBe('loom');
      expect(said('pet grue')).toBe(purrs);
      const talks = said('talk to grue');
      play('light torch');
      expect(said('pet grue')).not.toBe(purrs);
      expect(said('talk to grue')).not.toBe(talks);
      expect(veins().grue).toBe('friend');
    });
  });

  it('never strands you', () => {
    // with no gold, no gear and no magic, there's still a way through every room
    for (const id of VEINS_ROOMS) {
      const reached = new Set<RoomId>();
      for (let seed = 1; seed <= 30 && !reached.has('arch'); seed++) {
        start(id, [], { mana: 0, hp: 500, veins: { door: true } }, seed);
        reached.add(room());
        const home: Partial<Record<RoomId, string>> = { nest: 's', boiling: 'e', squeeze: 'e', loom: 's', glass: 's', market: 'e', hoard: 'w', roots: 's', orchard: 'w', shore: 'swim', river: 'light torch. s' };
        for (let step = 0; step < 12 && home[room()]; step++) {
          play(home[room()]!);
          reached.add(room());
        }
      }
      expect(reached.has('arch'), id).toBe(true);
    }
  });
});
