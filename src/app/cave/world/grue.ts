import { Ctx } from '../engine/types';
import { CaveIds, CaveThing } from './ids';

const DARK_STEPS_TO_GRUE = 3;

export const GRUE: CaveThing = {
  name: 'a grue',
  words: ['grue'],
  look: 'The grue keeps well away from your light. Probably.',
  fixed: true
};

// in the dark you can't really get anywhere, and wandering or resting too long is the end of you
export function grueWatches({ state, verb, say }: Ctx<CaveIds>): string | null {
  if (state.lit) {
    state.facts.darkSteps = 0;
    return null;
  }
  if (verb !== 'go' && verb !== 'wait') {
    return null;
  }
  state.facts.darkSteps++;
  if (state.facts.darkSteps < DARK_STEPS_TO_GRUE) {
    return verb === 'go' ? 'You stumble blindly through the dark. Something follows.' : 'Time passes. Something in the dark grows hungrier.';
  }
  state.facts.darkSteps = 0;
  say(
    verb === 'go'
      ? 'Oh no! You have walked into the slavering fangs of a grue!'
      : 'Oh no! You were eaten by a grue while you rested!'
  );
  say('*** You have died ***');
  return '...but this is only a 404 page, so you are fine. Try a light next time.';
}
