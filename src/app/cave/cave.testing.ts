import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { RawSpell, normalizeSpell } from 'src/app/models/spell';
import { Game } from './engine/game';
import { newState } from './engine/state';
import { toSpellbook } from './site-link';
import { CAVE } from './world';
import { Body, CaveIds, Facts, RoomId, ThingId, VEINS_WANDERERS, WANDERERS } from './world/ids';
import { NO_PAST } from './world/past';

// what the specs for the cave's areas share

const AREAS = ['upperCave', 'oldHalls', 'mines', 'chasm', 'veins'] as const;
type Area = (typeof AREAS)[number];

// only the facts that matter to a test, within each area too
export type SomeFacts = Partial<Omit<Facts, Area>> & { [A in Area]?: Partial<Facts[A]> };

const file = resolve(process.cwd(), 'src/assets/data/2024/spells.json');
export const SPELLS = toSpellbook((JSON.parse(readFileSync(file, 'utf8')).spell as RawSpell[]).map(spell => normalizeSpell(spell)));

// drops you in a room with the torch lit, carrying what you like. nothing wanders in, unless you say which room is spiked
export function dropIn(room: RoomId, carrying: readonly ThingId[] = [], facts: SomeFacts = {}, seed = 1, body: Body | null = null): Game<CaveIds> {
  const state = { ...newState(CAVE, seed, { past: { ...NO_PAST, body, died: !!body } }), room, lit: true };
  carrying.forEach(thing => (state.places[thing] = 'carried'));
  if (facts.spiked === undefined) {
    [...WANDERERS, ...VEINS_WANDERERS].forEach(id => (state.places[id] = 'carvings')); // busy elsewhere
  }
  Object.assign(state.facts, facts, Object.fromEntries(AREAS.map(area => [area, { ...state.facts[area], ...facts[area] }])));
  return new Game(CAVE, state, SPELLS);
}

// the same thing with one seed after another, until it comes out the way that's wanted
export function untilSeed(setUp: (seed: number) => void, wanted: () => boolean): void {
  for (let seed = 1; seed <= 300; seed++) {
    setUp(seed);
    if (wanted()) {
      return;
    }
  }
  throw new Error('never happened in 300 tries');
}

// to the death, and never yours
export function fight(game: Game<CaveIds>, target: ThingId): void {
  for (let round = 0; round < 80 && game.state.places[target] !== 'nowhere'; round++) {
    game.state.facts.hp = 30;
    game.play(`attack ${CAVE.things[target].words[0]}`);
  }
  if (game.state.places[target] !== 'nowhere') {
    throw new Error(`the ${target} is still there after 80 rounds`);
  }
}
