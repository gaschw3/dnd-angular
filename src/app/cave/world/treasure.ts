import { VerbName } from '../engine/types';
import { CaveCtx, CaveState, CaveThing, ThingId } from './ids';

// things that turn into gold the moment you take them, and only once. which ones you've had is kept in facts.looted,
// so a new one doesn't need any facts of its own

const GOLD_WORDS = ['gold', 'gp', 'coin', 'coins', 'money'];

export interface Prize {
  gold: number;
  found: (gold: number) => string; // said when you take it
  gone: string; // said if you try again
  by?: readonly VerbName[]; // every way to take it, if it's not just "take"
  isGold?: (state: CaveState) => boolean; // whether you can tell there's gold in it, so "take gold" means this
  stops?: (ctx: CaveCtx) => string | null; // whatever's in the way. null when nothing is
  then?: (ctx: CaveCtx) => void; // whatever comes of taking it
}

export function treasure(id: ThingId, prize: Prize, thing: CaveThing): CaveThing {
  const { gone, by = ['take'], isGold, stops } = prize;
  const take = (ctx: CaveCtx) => (isLooted(ctx.state, id) ? ctx.free(gone) : (stops?.(ctx) ?? loot(ctx, id, prize)));
  return {
    fixed: true,
    ...thing,
    called: state => [...(isGold?.(state) ? GOLD_WORDS : []), ...(thing.called?.(state) ?? [])],
    loot: state => !isLooted(state, id) && (thing.loot?.(state) ?? true),
    on: { ...Object.fromEntries(by.map(verb => [verb, take])), ...thing.on }
  };
}

export function isLooted({ facts }: CaveState, id: ThingId): boolean {
  return facts.looted.includes(id);
}

// takes it, whatever's in the way
export function loot(ctx: CaveCtx, id: ThingId, { gold, found, then }: Prize): string {
  ctx.state.facts.looted.push(id);
  ctx.state.gold += gold;
  ctx.say(found(gold), 'reward');
  then?.(ctx);
  return '';
}
