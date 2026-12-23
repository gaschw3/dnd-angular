import { CaveCtx, GEAR, ThingId } from './ids';

// the pack's straps are gone, so there's only so much of its gear you can carry
const HANDFUL = 3;

export function handsAreFull({ placeOf }: CaveCtx): boolean {
  return GEAR.filter(thing => placeOf(thing) === 'carried').length >= HANDFUL;
}

export function isGear(thing: ThingId): boolean {
  return (GEAR as readonly ThingId[]).includes(thing);
}
