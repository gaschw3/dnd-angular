import { Ctx, Ids, Reply } from './types';

export function asText<I extends Ids>(ctx: Ctx<I>, reply: Reply<I>): string {
  return (typeof reply === 'string' ? reply : reply(ctx)) ?? '';
}

export function tally<I extends Ids>({ state, world }: Ctx<I>): string {
  const best = (Object.values(world.points) as number[]).reduce((sum, points) => sum + points, 0);
  const score = state.feats.reduce((sum, feat) => sum + world.points[feat], 0);
  const rank = world.ranks.find(([atLeast]) => score >= atLeast)?.[1];
  return `Your score is ${score} of ${best}, with ${state.feats.length} of ${Object.keys(world.points).length} feats, in ${state.turns} move${state.turns === 1 ? '' : 's'}. This gives you the rank of ${rank}.`;
}
