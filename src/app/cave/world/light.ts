import { Ctx } from '../engine/types';
import { CaveIds, Facts } from './ids';

// torch or spell, light only counts once. a torch can still be lit by a spell's light, for when it's the flame you need
export function lightUp(ctx: Ctx<CaveIds>, from: Facts['lightFrom'], message: string): string {
  const { state } = ctx;
  if (state.lit) {
    if (from === 'spell' || state.facts.lightFrom === 'torch') {
      return 'You already have a light.';
    }
    state.facts.lightFrom = 'torch';
    return 'You strike flint to your torch.';
  }
  state.lit = true;
  state.facts.lightFrom = from;
  ctx.earn('light');
  ctx.say(message);
  ctx.describe();
  return '';
}

export function torchIsLit({ state }: Ctx<CaveIds>): boolean {
  return state.lit && state.facts.lightFrom === 'torch';
}
