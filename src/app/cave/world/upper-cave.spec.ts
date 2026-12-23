import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { newState } from '../engine/state';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveIds } from './ids';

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
});
