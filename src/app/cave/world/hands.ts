import { asText } from '../engine/replies';
import { CaveCtx, GEAR, ThingId } from './ids';

// the pack's straps are gone, so there's only so much of its gear you can carry
const HANDFUL = 3;

export function handsAreFull({ placeOf }: CaveCtx): boolean {
  return GEAR.filter(thing => placeOf(thing) === 'carried').length >= HANDFUL;
}

// only the gear counts, so say which things those are
export function handful(ctx: CaveCtx): string {
  return GEAR.filter(thing => ctx.placeOf(thing) === 'carried').map(thing => bareName(ctx, thing)).join(', ');
}

// 'a bent pipe' to 'bent pipe'
export function bareName(ctx: CaveCtx, thing: ThingId): string {
  return asText(ctx, ctx.world.things[thing].name).replace(/^(an?|some) /, '');
}

// "push" comes in as "open", and so does going at it with a crowbar
export function byHand(push: (ctx: CaveCtx) => string): (ctx: CaveCtx) => string | null {
  return ctx => (ctx.indirect ? null : push(ctx));
}

export function isGear(thing: ThingId): boolean {
  return (GEAR as readonly ThingId[]).includes(thing);
}
