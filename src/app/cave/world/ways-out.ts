import { Filters } from '../engine/types';
import { WayOutId } from './ids';

// where on the site each way out leads
export const WAYS_OUT: Readonly<Record<WayOutId, string>> = {
  home: '/',
  petrified: '/conditions/petrified',
  spells: '/spells',
  items: '/items',
  ironHowl: '/map/iron-howl-vol-nurim',
  koan: '/lore/on-the-four-silences'
};

// some of them lead to a list, and say what should be on it
export function addressOf(wayOut: WayOutId, filters: Filters = {}): string {
  const query = new URLSearchParams(filters).toString();
  return `${WAYS_OUT[wayOut]}${query && `?${query}`}`;
}
