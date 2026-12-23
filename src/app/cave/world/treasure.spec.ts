import { describe, expect, it } from 'vitest';

import { Game } from '../engine/game';
import { newState, readState } from '../engine/state';
import { CAVE } from '.';
import { CaveIds, CaveThing, CaveWorld, Facts } from './ids';
import { Prize, treasure } from './treasure';

// a hoard of its own in the first room, so these check the rules and not any one treasure
describe('treasure', () => {
  const plain: Prize = { gold: 7, found: gold => `${gold} gp!`, gone: 'All gone.' };

  function lay(prize: Partial<Prize> = {}, more: Partial<CaveThing> = {}): Game<CaveIds> {
    const chalk = treasure('chalk', { ...plain, ...prize }, { name: 'a hoard', words: ['hoard'], look: 'Shiny.', ...more });
    const world: CaveWorld = { ...CAVE, things: { ...CAVE.things, chalk } };
    const state = newState(world, 1);
    state.lit = true;
    state.places.chalk = 'cave';
    return new Game(world, state);
  }
  const said = (game: Game<CaveIds>, command: string) => game.play(command).lines.map(({ text }) => text);

  it('pays out once, and then costs no time', () => {
    const game = lay();
    expect(said(game, 'take hoard')).toEqual(['7 gp!']);
    expect(game.state).toMatchObject({ gold: 7, turns: 1, facts: { looted: ['chalk'] } });
    expect(said(game, 'take hoard')).toEqual(['All gone.']);
    expect(game.state).toMatchObject({ gold: 7, turns: 1 });
  });

  it('is what "take all" goes for, until it is gone', () => {
    const game = lay();
    game.play('take all. take all');
    expect(game.state.gold).toBe(7);
    const shut = lay({}, { loot: () => false });
    shut.play('take all');
    expect(shut.state.gold).toBe(0);
  });

  it('can be taken however it says, and still reacts to anything else', () => {
    const game = lay({ by: ['open', 'search'] }, { on: { prod: 'Clink.', search: 'You look it over.' } });
    game.play('search hoard. take hoard');
    expect(game.state.gold).toBe(0);
    game.play('open hoard');
    expect(game.state.gold).toBe(7);
  });

  it('goes by "gold" only when you can see that it is', () => {
    for (const [isGold, gold] of [[() => true, 7], [() => false, 0], [undefined, 0]] as const) {
      const game = lay({ isGold });
      game.play('take gold');
      expect(game.state.gold).toBe(gold);
    }
  });

  it('can have something in the way, and something come of it', () => {
    const game = lay({
      stops: ({ state }) => (state.facts.hp < 30 ? null : 'It bites.'),
      then: ctx => ctx.say('It rumbles.')
    });
    expect(said(game, 'take hoard')).toEqual(['It bites.']);
    expect(game.state.facts.looted).toEqual([]);
    game.state.facts.hp = 29;
    expect(said(game, 'take hoard')).toEqual(['7 gp!', 'It rumbles.']);
  });

  it('stays taken in a save, and comes back with the next delve', () => {
    const { state } = lay();
    const looted: Facts['looted'] = ['sack', 'coins'];
    state.facts.looted = looted;
    expect(readState(CAVE, JSON.parse(JSON.stringify(state)))?.facts.looted).toEqual(looted);
    expect(newState(CAVE, 1, state).facts.looted).toEqual([]);
  });
});
