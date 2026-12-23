import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeSpell } from 'src/app/models/spell';
import { Game } from '../engine/game';
import { exitRoom } from '../engine/map';
import { newState } from '../engine/state';
import { DIRECTIONS, Direction } from '../engine/types';
import { VERB_WORDS } from '../engine/verbs';
import { toSpellbook } from '../site-link';
import { CAVE } from '.';
import { CaveRoom, CaveThing, RoomId, ThingId, VEINS_WANDERERS, WANDERERS } from './ids';
import { TAGGED_SPELLS } from './spell-tags';

// checks on how the cave is put together, for mistakes the types can't catch

const rooms = Object.entries(CAVE.rooms) as [RoomId, CaveRoom][];
const things = Object.entries(CAVE.things) as [ThingId, CaveThing][];
// these turn up later
const OFFSTAGE: readonly ThingId[] = [
  ...WANDERERS, ...VEINS_WANDERERS, 'skeleton', 'pipe', 'key', 'ring', 'troll', 'watcher', 'balrog', 'whip', 'body', 'bottle', 'double', 'follower', 'threads', 'scales'
];
const BACK: Record<Direction, Direction> = { north: 'south', south: 'north', east: 'west', west: 'east', up: 'down', down: 'up' };
const STEP: Record<Direction, readonly [number, number, number]> = {
  north: [0, 1, 0],
  south: [0, -1, 0],
  west: [-1, 0, 0],
  east: [1, 0, 0],
  up: [0, 0, 1],
  down: [0, 0, -1]
};
const spells = toSpellbook(
  JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/data/2024/spells.json'), 'utf8')).spell.map((spell: any) => normalizeSpell(spell))
);
// standing in a room with the light on
const visit = (room: RoomId) => new Game(CAVE, { ...newState(CAVE, 1), room, lit: true }, spells);
const passages = rooms.flatMap(([from, room]) =>
  DIRECTIONS.flatMap(direction => {
    const exit = room.exits[direction];
    const to = exit && exitRoom(exit);
    return to ? [{ from, direction, to }] : [];
  })
);

describe('the cave', () => {
  it('has its own name for every feat', () => {
    const names = Object.values(CAVE.feats);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has a name for every floor', () => {
    expect(rooms.filter(([, { at }]) => !CAVE.levels[at[2]])).toEqual([]);
  });

  it('has a rank for every score, and all of them can be reached', () => {
    const scores = CAVE.ranks.map(([atLeast]) => atLeast);
    expect(scores).toEqual([...new Set(scores)].sort((a, b) => b - a));
    expect(scores.at(-1)).toBe(0);
    expect(scores[0]).toBeLessThanOrEqual(Object.values(CAVE.points).reduce((sum, points) => sum + points, 0));
  });

  it('can be explored from end to end', () => {
    const reached = new Set<RoomId>([CAVE.start]);
    for (const room of reached) {
      passages.filter(({ from }) => from === room).forEach(({ to }) => reached.add(to));
    }
    expect([...reached].sort()).toEqual(rooms.map(([id]) => id).sort());
  });

  it('lets you go back the way you came', () => {
    const oneWay = passages.filter(({ from, direction, to }) => {
      const back = CAVE.rooms[to].exits[BACK[direction]];
      return !back || exitRoom(back) !== from;
    });
    expect(oneWay).toEqual([]);
  });

  it('gives every room its own spot and mark on its level', () => {
    const spots = rooms.map(([, { at }]) => at.join());
    const marks = rooms.map(([, { at, mark }]) => `${at[2]} ${mark}`);
    expect(new Set(spots).size).toBe(spots.length);
    expect(new Set(marks).size).toBe(marks.length);
    // these mean something else on the map
    expect(rooms.filter(([, { mark }]) => mark.length !== 1 || '@?*^v|-'.includes(mark))).toEqual([]);
  });

  it('has rooms where their exits say they are', () => {
    const crooked = passages.filter(({ from, direction, to }) => {
      const gap = CAVE.rooms[to].at.map((value, axis) => value - CAVE.rooms[from].at[axis]);
      // any distance is fine, as long as it's straight that way
      return gap.some((value, axis) => Math.sign(value) !== STEP[direction][axis]);
    });
    expect(crooked).toEqual([]);
  });

  it('puts every thing in exactly one place', () => {
    const placed = [...CAVE.carried, ...CAVE.everywhere, ...OFFSTAGE, ...rooms.flatMap(([, room]) => room.things ?? [])];
    expect([...placed].sort()).toEqual(things.map(([id]) => id).sort());
  });

  it('keeps nothing in its facts that a save would lose', () => {
    expect(JSON.parse(JSON.stringify(CAVE.facts))).toEqual(CAVE.facts);
  });

  it('lets you examine everything by the name it goes by', () => {
    const unclear = rooms.flatMap(([id, room]) =>
      [...CAVE.carried, ...(room.things ?? [])].flatMap(thing => {
        const { name } = CAVE.things[thing];
        const called = typeof name === 'string' ? name : CAVE.things[thing].words[0];
        const [{ text }] = visit(id).play(`examine ${called}`).lines;
        return /^(You see no|Which do you mean)/.test(text) ? [`${id}: ${called}: ${text}`] : [];
      })
    );
    expect(unclear).toEqual([]);
  });

  it('lets you examine what turns up later, too', () => {
    const unclear = OFFSTAGE.flatMap(thing => {
      const game = visit('landing');
      game.state.places[thing] = 'landing';
      const [{ text }] = game.play(`examine ${CAVE.things[thing].words[0]}`).lines;
      return !text || /^(You see no|Which do you mean)/.test(text) ? [`${thing}: ${text}`] : [];
    });
    expect(unclear).toEqual([]);
  });

  it('only finishes words that lead somewhere', () => {
    const wrong = rooms.flatMap(([id]) => {
      const game = visit(id);
      game.play('look');
      const offered = [...'abcdefghijklmnopqrstuvwxyz'].flatMap(letter => game.complete(`x ${letter}`));
      return offered.filter(line => /^(You see no|I don't know)/.test(visit(id).play(line).lines[0].text)).map(line => `${id}: ${line}`);
    });
    expect(wrong).toEqual([]);
  });

  // some names are verbs too, like the torch
  it('takes the name of anything for an answer', () => {
    const names = [...CAVE.carried].flatMap(thing => CAVE.things[thing].words);
    const missed = names.filter(name => {
      const asked = visit('vault');
      asked.play('examine');
      return asked.play(name).lines[0].text !== visit('vault').play(`examine ${name}`).lines[0].text;
    });
    expect(missed).toEqual([]);
  });

  it.each(rooms.map(([id]) => id))('has an answer to every spell in the %s', id => {
    const silent = [...spells.values()].filter(spell => !visit(id).play(`cast ${spell.name}`).lines.length).map(spell => spell.id);
    expect(silent).toEqual([]);
  });

  it('has no sayings that hide a command', () => {
    expect(Object.keys(CAVE.sayings).filter(saying => VERB_WORDS.has(saying))).toEqual([]);
  });

  // a spell's name on its own should cast it. one-word names like "light" and "jump" are left as commands
  it('knows every spell that sounds like a command', () => {
    const names = [...spells.values()].map(({ name }) => name.toLowerCase());
    const alike = names.filter(name => name.includes(' ') && VERB_WORDS.has(name.split(' ')[0]));
    expect([...CAVE.spells.likeCommands].sort()).toEqual(alike.sort());
  });

  it('only tags spells that exist', () => {
    expect([...TAGGED_SPELLS.keys(), ...Object.keys(CAVE.spells.byId)].filter(id => !spells.has(id))).toEqual([]);
  });
});
