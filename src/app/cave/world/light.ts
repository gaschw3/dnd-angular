import { Ctx } from '../engine/types';
import { CaveIds, Facts } from './ids';

// torch or spell, light only counts once
export function lightUp({ state, earn }: Ctx<CaveIds>, from: Facts['lightFrom'], message: string): string {
  if (state.lit) {
    return 'You already have a light.';
  }
  state.lit = true;
  state.facts.lightFrom = from;
  earn('light');
  return message;
}

export function torchIsLit({ state }: Ctx<CaveIds>): boolean {
  return state.lit && state.facts.lightFrom === 'torch';
}
