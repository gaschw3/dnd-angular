import { Filters } from '../engine/types';
import { WayOutId } from './ids';

// where on the site each way out leads
export const WAYS_OUT: Readonly<Record<WayOutId, string>> = {
  home: '/',
  petrified: '/conditions/petrified',
  spells: '/spells/spell-engine',
  items: '/items',
  ironHowl: '/map/iron-howl-vol-nurim',
  koan: '/lore/on-the-four-silences',
  vamasMaw: '/map/vamas-maw',
  worldTree: '/map/world-tree',
  hoardBuilder: '/hoard-builder'
};

// how the journal lists the ones you've found
export const WAYS_OUT_NAMES: Readonly<Record<WayOutId, string>> = {
  home: 'the way you came in',
  petrified: 'the statue garden',
  spells: 'the spell engine',
  items: 'the lift',
  ironHowl: 'the ore cart',
  koan: 'the riddle door',
  vamasMaw: 'the boiling tunnel',
  worldTree: 'the great roots',
  hoardBuilder: 'the dragon\'s hoard'
};

// some of them lead to a list, and say what should be on it
export function addressOf(wayOut: WayOutId, filters: Filters = {}): string {
  const query = new URLSearchParams(filters).toString();
  return `${WAYS_OUT[wayOut]}${query && `?${query}`}`;
}
