import { getXpByCr } from 'src/app/shared/helpers/monster/monster.utils';
import type { MonsterChoices, RankId } from './types';

export interface Rank {
  id: RankId;
  name: string;
  summary: string;
  hp: number; // multiplier
  damage: number; // multiplier, for its own turn
  worth: number; // in normal monsters of the same CR
  oneAttack?: boolean;
  fewestAttacks?: number; // so that attacks outside its turn aren't too big at low CRs
}

// Elites and minions were tried in simulated fights against four characters who focus their attacks, from CR 1 to 20.
// Conflux Creatures' legendary monsters have the usual HP and AC for their CR, and deal about 80% of the damage on their own turns.
export const RANKS: readonly Rank[] = [
  { id: 'minion', name: 'Minion', summary: 'Goes down in a hit or two, for fights with a crowd', hp: 0.12, damage: 0.6, worth: 0.2, oneAttack: true },
  { id: 'normal', name: 'Normal', summary: 'The usual numbers for its CR', hp: 1, damage: 1, worth: 1 },
  { id: 'elite', name: 'Elite', summary: 'Takes the place of two monsters', hp: 2, damage: 1.5, worth: 2 },
  { id: 'boss', name: 'Boss', summary: 'Acts between turns with legendary actions', hp: 1, damage: 0.8, worth: 1, fewestAttacks: 2 }
];

const NORMAL = RANKS[1];

export const rankOf = ({ rank }: Pick<MonsterChoices, 'rank'>): Rank => RANKS.find(({ id }) => id === rank) ?? NORMAL;

export function worthText(choices: Pick<MonsterChoices, 'cr' | 'rank'>): string {
  const { worth } = rankOf(choices);
  const amount =
    worth < 1
      ? `Worth about 1/${Math.round(1 / worth)} of a CR ${choices.cr} monster`
      : worth > 1
        ? `Worth about ${worth} CR ${choices.cr} monsters`
        : `Worth one CR ${choices.cr} monster`;
  return `${amount} (${Math.round(getXpByCr(choices.cr) * worth).toLocaleString('en-US')} XP)`;
}
