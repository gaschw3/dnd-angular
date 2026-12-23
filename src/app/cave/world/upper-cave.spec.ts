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
    for (let round = 0; round < 50 && game.state.facts.mimic === 'awake'; round++) {
      play('attack');
    }
    expect(game.state.facts.mimic).toBe('dead');
  }

  it('can be played through for the top score', () => {
    play('light torch. n. x carving. s. e. take coins. cast feather fall. open chest');
    fightMimic();
    const { lines, leave } = play('up. w. up');
    expect(leave).toEqual({ to: 'home', done: true });
    expect(lines.at(-1)?.text).toContain(CAVE.ranks[0][1]);
  });

  it('has a grue for anyone who wanders in the dark', () => {
    play('e. e');
    expect(game.state.facts.darkSteps).toBe(2);
    play('e');
    expect(game.state).toMatchObject({ room: 'cave', facts: { darkSteps: 0 } });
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
    expect(game.state.facts.mimic).toBe('awake');
    play('up. cast misty step. cast teleport');
    expect(game.state.room).toBe('hollow');
    fightMimic();
    const { gold } = game.state;
    play('attack. open. up');
    expect(game.state).toMatchObject({ room: 'stream', gold });
  });

  it('only wakes the mimic with a spell aimed at it, and then any will do', () => {
    play('light. e. cast feather fall. cast fireball');
    expect(game.state.facts.mimic).toBe('chest');
    play('cast fire bolt at the chest');
    expect(game.state.facts.mimic).toBe('awake');
    play('cast fireball');
    expect(game.state.facts.mimic).toBe('dead');
  });

  it('knows a lit torch from a light spell', () => {
    play('cast light');
    expect(game.view()).toMatchObject({ lit: true, carrying: ['a torch (unlit)', expect.any(String), expect.any(String)] });
    play('light torch');
    expect(game.view().carrying[0]).toBe('a torch (unlit)');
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
