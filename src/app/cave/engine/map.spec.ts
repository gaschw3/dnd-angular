import { describe, expect, it } from 'vitest';

import { drawMap } from './map';
import { newState } from './state';
import { Ids, Room, World } from './types';

interface MapIds extends Ids {
  room: 'a' | 'b' | 'c' | 'd' | 'e';
  thing: never;
  tag: never;
  feat: never;
  wayOut: 'outside';
  facts: Record<string, never>;
}
const room = (mark: string, at: Room<MapIds>['at'], exits: Room<MapIds>['exits']): Room<MapIds> => ({ name: `Room ${mark}`, mark, at, look: '', exits });

//   b
//   |
//   a---------c     (a long passage)
//             v d is below c, e is off d
const WORLD = {
  levels: { 0: 'Top', [-1]: 'Bottom' },
  rooms: {
    a: room('a', [0, 0, 0], { north: 'b', east: 'c', up: { out: 'outside', say: '' } }),
    b: room('b', [0, 1, 0], { south: 'a' }),
    c: room('c', [2, 0, 0], { west: 'a', down: 'd', south: { out: 'outside', say: '' } }),
    d: room('d', [2, 0, -1], { up: 'c', west: 'e' }),
    e: room('e', [1, 0, -1], { east: 'd' })
  }
} as unknown as World<MapIds>;

function draw(here: MapIds['room'], seen: MapIds['room'][]) {
  const world = { ...WORLD, start: here, facts: {}, past: {}, points: {}, feats: {}, waysOut: { outside: '' }, version: 1 };
  return drawMap(world, newState(world, 1, { seen }));
}

describe('drawMap', () => {
  it('has nothing to draw before you have seen anything', () => {
    expect(draw('a', [])).toBeUndefined();
  });

  it('marks exits you have not tried', () => {
    expect(draw('a', ['a'])?.text).toBe([' ?', ' |*', '[@]---?'].join('\n'));
  });

  it('marks the ways out of the cave, whether or not you have tried them', () => {
    expect(draw('c', ['c'])?.key).toEqual(['@ Room c', '? not tried yet', '* way out', 'v way down']);
    expect(draw('c', ['c'])?.alt).toContain('south to the way out');
  });

  it('joins rooms you know, however long the passage', () => {
    expect(draw('b', ['a', 'b', 'c'])?.text).toBe(['[@]', ' |*', '[a]---------[c]', '            v|', '             *'].join('\n'));
  });

  it('only shows the level you are on', () => {
    const map = draw('d', ['a', 'c', 'd']);
    expect(map?.text).toBe(['       ^', '?---[@]'].join('\n').replace('       ^', '      ^'));
    expect(map?.key).toEqual(['@ Room d', '? not tried yet', '^ way up']);
  });

  it('puts the ways on into words', () => {
    expect(draw('a', ['a', 'b'])?.alt).toBe('Map. You are in: Room a. Ways on: north to Room b, east not tried yet, up to the way out.');
  });
});
