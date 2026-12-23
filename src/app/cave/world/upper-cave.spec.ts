import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState, readKept } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveIds } from './ids';
import { NO_PAST } from './past';

// what happens, not how it's worded, so the prose and the prizes can change freely

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
const spells = toSpellbook(JSON.parse(readFileSync(file, 'utf8')).spell.map((spell: any) => normalizeSpell(spell)));

describe('the upper cave', () => {
  let game: Game<CaveIds>;
  const play = (commands: string) => game.play(commands);

  beforeEach(() => {
    game = new Game(CAVE, newState(CAVE, 1), spells);
  });

  function fightMimic(): void {
    for (let round = 0; round < 50 && game.state.facts.upperCave.mimic === 'awake'; round++) {
      game.state.facts.hp = 30;
      play('attack');
    }
    expect(game.state.facts.upperCave.mimic).toBe('dead');
  }

  it('can be played through for everything it has', () => {
    play('light torch. n. x carving. s. e. take coins. cast feather fall. open chest');
    fightMimic();
    play('up. w');
    game.state.places.rope = 'carried';
    expect([...game.state.feats].sort()).toEqual(['carving', 'gold', 'hollow', 'light', 'mimic']);
    const haul = game.state.gold;
    expect(play('up').leave).toEqual({ to: 'home', done: true });
    expect(game.state.past.best).toBe(haul);
  });

  it('has a grue for anyone who wanders in the dark', () => {
    play('e. e');
    expect(game.state.facts.darkSteps).toBe(2);
    expect(play('e').over).toBe(true);
    expect(game.state).toMatchObject({ room: 'cave', turns: 0, facts: { darkSteps: 0 } });
  });

  it('puts its light out when asked, unless somebody minds', () => {
    for (const how of ['douse torch', 'extinguish the torch', 'put out torch', 'put torch out', 'turn off the light', 'snuff out torch', 'blow out the torch']) {
      game = new Game(CAVE, newState(CAVE, 1), spells);
      for (const on of ['light torch', 'turn on torch', 'turn the torch on', 'strike flint', 'strike a light']) {
        play(on);
        expect(game.state.lit, on).toBe(true);
        play(how);
        expect(game.state.lit, how).toBe(false);
      }
      play('cast light');
      play(how);
      expect(game.state.lit, how).toBe(false);
    }
    play('light');
    game.state.places.lamplighter = 'cave';
    game.state.facts.oldHalls.lamplighter = 'hired';
    play('douse torch');
    expect(game.state.lit).toBe(true);
  });

  it('knows other ways to ask', () => {
    play('light');
    const { turns } = game.state;
    for (const [how, plain] of [['check hp', 'hp'], ['check my health', 'hp'], ['check map', 'map'], ['show me the map', 'map'], ['look at map', 'map'], ['check inventory', 'i'], ['investigate', 'look'], ['investigate the torch', 'x torch']]) {
      expect(play(how).lines, how).toEqual(play(plain).lines);
    }
    expect(game.state.turns).toBe(turns);
    for (const how of ['put down pole', 'set down the pole', 'put the pole down', 'put pole back']) {
      game.state.places.pole = 'carried';
      play(how);
      expect(game.state.places.pole, how).toBe('cave');
    }
  });

  it('keeps the map to itself in the dark', () => {
    play('light. e');
    expect(play('map').lines.some(line => line.kind === 'map')).toBe(true);
    play('douse torch');
    expect(play('map').lines.some(line => line.kind === 'map')).toBe(false);
  });

  it('lets you look at yourself, and shows what has happened to you', () => {
    const seen = (how = 'x me') => play(how).lines.map(line => line.text).join(' ');
    play('light');
    const { turns } = game.state;
    const looks = [seen()];
    // each of these shows, on top of the last
    const changes: ((state: typeof game.state) => unknown)[] = [
      ({ facts }) => (facts.hp = 25),
      ({ facts }) => (facts.hp = 15),
      ({ facts }) => (facts.hp = 5),
      ({ places }) => (places.shirt = 'carried'),
      ({ facts }) => (facts.wardedUntil = 999),
      ({ facts }) => (facts.drained = 5),
      ({ facts }) => (facts.veins.fruit = 'eaten'),
      ({ facts }) => (facts.veins.cursed = true),
      ({ facts }) => (facts.veins.greed = 8),
      ({ facts }) => (facts.veins.shadow = 'sold'),
      ({ facts }) => (facts.veins.name = 'sold'),
      ({ facts, places }) => {
        places.ring = 'carried';
        facts.mines.ring = 'worn';
      }
    ];
    for (const change of changes) {
      change(game.state);
      looks.push(seen());
    }
    expect(new Set(looks).size).toBe(looks.length);
    expect(game.state.turns).toBe(turns);
    for (const how of ['look at myself', 'examine me', 'check self']) {
      expect(seen(how), how).toBe(looks.at(-1));
    }
  });

  it('takes a spell for yourself as one with no target, and not one that hurts', () => {
    const start = (spell: string) => {
      game = new Game(CAVE, newState(CAVE, 1), spells);
      Object.assign(game.state, { lit: true });
      game.state.facts.hp = 10;
      const { leave } = play(spell);
      const { facts, turns } = game.state;
      return { leave, hp: facts.hp, mana: facts.mana, wardedUntil: facts.wardedUntil, turns };
    };
    for (const spell of ['cure wounds', 'shield', 'spider climb']) {
      expect(start(`cast ${spell} on me`), spell).toEqual(start(`cast ${spell}`));
    }
    expect(start('cast cure wounds on myself').hp).toBeGreaterThan(10);
    for (const spell of ['fire bolt', 'burning hands']) {
      expect(start(`cast ${spell} at me`), spell).toMatchObject({ hp: 10, mana: 12, turns: 0 });
    }
    play('cast fireball at me');
    expect(game.state.facts.hp).not.toBe(10);

    // if it kills you, your score isn't part of the spell
    game = new Game(CAVE, newState(CAVE, 1), spells);
    game.state.lit = true;
    game.state.facts.hp = 1;
    const { lines, over } = play('cast fireball at me');
    expect(over).toBe(true);
    expect(lines.map(line => line.kind)).not.toContain('magic');
  });

  it('has an answer for the things people always try', () => {
    for (const lit of [true, false]) {
      for (const how of ['sing', 'sing a song', 'dance', 'smell', 'smell the draft', 'sniff', 'hide', 'hide behind the rock', 'undo', 'diagnose', 'damn it']) {
        game = new Game(CAVE, newState(CAVE, 1), spells);
        Object.assign(game.state, { lit });
        const { lines } = play(how);
        expect(lines, how).toHaveLength(1);
        expect(lines[0].text, how).not.toMatch(/I don't know|You see no|too dark/);
      }
    }
  });

  it('needs a rope or a spell to climb out', () => {
    const start = (rope: 'carried' | 'cave' | 'nook', lit = true) => {
      game = new Game(CAVE, newState(CAVE, 1), spells);
      Object.assign(game.state, { lit });
      game.state.places.rope = rope;
    };
    const leaves = (how: string) => play(how).leave?.to;
    for (const how of ['up', 'climb', 'climb chimney', 'climb rope', 'use rope', 'throw rope up', 'cast feather fall', 'cast misty step']) {
      for (const rope of ['nook', 'cave'] as const) {
        start(rope);
        expect(leaves(how), how).toBeUndefined();
        expect(game.state.room, how).toBe('cave');
      }
    }
    for (const how of ['up', 'climb', 'climb chimney', 'climb rope', 'use rope', 'tie rope to chimney', 'throw rope', 'throw rope up', 'throw the rope up the chimney']) {
      start('carried');
      expect(leaves(how), how).toBe('home');
      expect(game.state.waysOut, how).toEqual(['home']);
      start('carried', false);
      expect(leaves(how), how).toBeUndefined();
    }
    for (const how of ['cast fly', 'levitate', 'cast spider climb']) {
      start('nook');
      expect(leaves(how), how).toBe('home');
      start('nook', false);
      expect(leaves(how), how).toBeUndefined();
    }
  });

  it('only lets you down the crack gently', () => {
    play('light. e. down. jump. cast fire bolt');
    expect(game.state.room).toBe('stream');
    for (const spell of ['feather fall', 'levitate', 'spider climb']) {
      play(`cast ${spell}`);
      expect(game.state.room, spell).toBe('hollow');
      play('up');
    }
  });

  it('pays out once', () => {
    play('light. e. take coins');
    const { gold } = game.state;
    expect(gold).toBeGreaterThan(0);
    play('take coins. take all');
    expect(game.state.gold).toBe(gold);
  });

  it('has a mimic that holds on until it is dead', () => {
    play('light. e. cast feather fall. up. cast feather fall. cast knock');
    expect(game.state.facts.upperCave.mimic).toBe('awake');
    play('up. cast misty step. cast teleport');
    expect(game.state.room).toBe('hollow');
    fightMimic();
    const { gold } = game.state;
    play('attack. open. up');
    expect(game.state).toMatchObject({ room: 'stream', gold });
  });

  it('only wakes the mimic with a spell aimed at it, and then any will do', () => {
    play('light. e. cast feather fall. cast shatter');
    expect(game.state.facts.upperCave.mimic).toBe('chest');
    play('cast fire bolt at the chest');
    expect(game.state.facts.upperCave.mimic).toBe('awake');
    for (let round = 0; round < 10 && game.state.facts.upperCave.mimic === 'awake'; round++) {
      Object.assign(game.state.facts, { hp: 30, mana: 12 });
      play('cast shatter');
    }
    expect(game.state.facts.upperCave.mimic).toBe('dead');
  });

  it('has a mimic that lets go once it has lost interest', () => {
    const said = (commands: string) => play(commands).lines.map(line => line.text).join('\n');
    play('light. e. cast feather fall. open chest');
    const held = { look: said('look'), open: said('open chest') };
    Object.assign(game.state.facts, { hp: 30, calm: ['chest'] });
    expect(said('look')).not.toBe(held.look);
    expect(said('open chest')).not.toBe(held.open);
    expect(said('cast misty step')).not.toContain('stuck');
    play('leave');
    expect(game.state.room).toBe('stream');
  });

  it('shows a careful look both the mimic and the way out', () => {
    play('light. e. cast feather fall. cast true seeing');
    expect(game.state.facts).toMatchObject({ upperCave: { mimic: 'chest' }, oldHalls: { hollowDoor: true } });
  });

  it('has a mimic that bites the pole first', () => {
    game.state.places.pole = 'carried';
    play('light. e. cast feather fall. prod chest');
    expect(game.state.facts).toMatchObject({ hp: 30, upperCave: { mimic: 'awake' } });
  });

  it('shows you the room when you light it, but not when you only change lights', () => {
    const titles = (commands: string) => play(commands).lines.filter(line => line.kind === 'title').map(line => line.text);
    const here = [CAVE.rooms.cave.name];
    expect(titles('light torch')).toEqual(here);
    expect(titles('cast darkness')).toEqual([]);
    expect(titles('cast light')).toEqual(here);
    expect(titles('light torch')).toEqual([]);
    expect(titles('cast light')).toEqual([]);
  });

  it('tells you about your spells, for free', () => {
    game.state.facts.mana = 7;
    const [answer] = play('spells').lines;
    expect(answer.text).toContain('7');
    for (const how of ['read spellbook', 'read spells', 'x my spells']) {
      expect(play(how).lines, how).toEqual([answer]);
    }
    expect(game.state.turns).toBe(0);
    // every spell it names is one you can cast
    for (const name of ['Light', 'Detect Magic', 'Speak with Dead']) {
      expect(answer.text).toContain(name);
      expect([...spells.values()].map(spell => spell.name)).toContain(name);
    }
  });

  it('knows a lit torch from a light spell', () => {
    play('cast light');
    expect(game.view()).toMatchObject({ lit: true, carrying: ['a torch (unlit)', expect.any(String), expect.any(String)] });
    // but one can be lit while the other's going
    play('light torch');
    expect(game.view().carrying[0]).toBe('a torch (lit)');
    play('cast darkness. light torch');
    expect(game.view()).toMatchObject({ lit: true, carrying: ['a torch (lit)', expect.any(String), expect.any(String)] });
  });

  it('holds spells back for a while after an antimagic field', () => {
    play('light. e. cast antimagic field. cast feather fall');
    expect(game.state.room).toBe('stream');
    play('wait. wait. wait. wait. cast feather fall');
    expect(game.state.room).toBe('hollow');
  });

  it('scratches warnings onto the wall from past delves, keeping the latest four', () => {
    // grue in the dark adds a warning for the next delve
    play('e. e. e');
    expect(game.state.past.wall).toEqual(['LIGHT THE TORCH FIRST']);
    const afterGrue = play('light. n. x wall').lines.map(line => line.text).join('\n');
    expect(afterGrue).toContain('LIGHT THE TORCH FIRST');

    // repeats move to the end instead of duplicating, and older ones fall off after four
    game.state.past.wall = ['ONE', 'TWO', 'THREE', 'FOUR'];
    play('s. douse torch. e. e. e');
    expect(game.state.past.wall).toEqual(['TWO', 'THREE', 'FOUR', 'LIGHT THE TORCH FIRST']);

    // saved walls are trimmed and cleaned too
    const kept = readKept(CAVE, { past: { ...NO_PAST, wall: ['A', 'B', 'C', 'D', 'E', 42 as unknown as string] } });
    expect(kept.past.wall).toEqual(['B', 'C', 'D', 'E']);
  });

  it('keeps your own chalk mark on the scratched wall across delves, until you wipe it off', () => {
    game.state.places.chalk = 'carried';
    play('light. n');
    expect(game.state.past.chalked).toBe(false);
    play('use chalk');
    expect(game.state.past.chalked).toBe(true);
    const marked = play('x wall').lines[0].text;
    // survives dying and starting a new delve
    play('s. douse torch. e. e. e');
    expect(game.state.past.chalked).toBe(true);
    expect(play('light. n. x wall').lines.map(line => line.text).join('\n')).toContain('chalk');
    // wiping clears the chalk without touching the stone scratches
    play('wipe wall');
    expect(game.state.past.chalked).toBe(false);
    expect(play('x wall').lines[0].text).not.toBe(marked);
  });
});
