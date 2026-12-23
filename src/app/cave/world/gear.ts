import { foesHere, heal, nothingWandersInto, wound } from './combat';
import { handsAreFull } from './hands';
import { CaveCtx, CaveState, CaveThing, GEAR, GearFacts } from './ids';
import { torchIsLit } from './light';
import { ALL_MONSTERS } from './monsters';

// what's in the abandoned pack in the upper cave. you can only take a few; see hands.ts

export const GEAR_FACTS: GearFacts = { rope: 'coiled', poleFeet: 10, spiked: '' };

export const gear = {
  pole: {
    name: ({ state }) => `a ${state.facts.poleFeet}-foot pole`,
    words: ['pole', '10-foot', '5-foot', 'ten-foot', 'wooden'],
    look: ({ state }) => (state.facts.poleFeet === 10 ? 'Ten feet of wood. Never leave home without it.' : 'Five feet of wood. It used to be longer.'),
    use: 'prod',
    qualities: ['long'],
    on: { take: takeGear }
  },
  rope: {
    name: 'a coil of rope',
    words: ['rope', 'coil', 'hempen'],
    look: 'Fifty feet of hempen rope.',
    here: ({ state }) => (state.facts.rope === 'tied' ? 'A rope hangs down the crack.' : null),
    loot: state => state.facts.rope !== 'tied',
    on: {
      take: ctx => {
        const stopped = takeGear(ctx);
        if (stopped === null && ctx.placeOf('rope') !== 'carried') {
          ctx.state.facts.rope = 'coiled';
        }
        return stopped;
      },
      use: ctx => {
        if (ctx.state.room !== 'stream' || (ctx.indirect && ctx.indirect !== 'crack')) {
          return ctx.free("There's nothing here that needs a rope.");
        }
        ctx.put('rope', 'stream');
        ctx.state.facts.rope = 'tied';
        return 'You tie the rope to a rock and drop the other end down the crack.';
      }
    }
  },
  chalk: {
    name: 'a stick of chalk',
    words: ['chalk', 'stick'],
    look: 'White chalk, for marking walls.',
    on: {
      take: takeGear,
      // the chapel has a better use for it
      use: ctx => (ctx.state.room === 'chapel' ? null : 'You draw a little glyph on the wall.')
    }
  },
  oil: {
    name: 'a flask of oil',
    words: ['oil', 'flask'],
    look: 'Lamp oil. It burns well, and makes a passable throwable.',
    use: 'throw',
    on: {
      take: takeGear,
      light: 'Not while you\'re holding it.',
      drink: 'Eww. No.',
      throw: throwOil
    }
  },
  spikes: {
    name: 'some iron spikes',
    words: ['spikes', 'spike', 'iron'],
    look: ({ state }) => (wedged(state) ? 'Wedged in tight.' : 'Iron spikes, good for wedging a door shut while you sleep.'),
    here: ({ state }) => (wedged(state) ? 'The ways in are wedged shut with spikes.' : null),
    loot: state => !wedged(state),
    on: {
      take: ctx => (wedged(ctx.state) ? ctx.free('You hammered them in too well.') : takeGear(ctx)),
      use: ctx => {
        if (foesHere(ctx).length) {
          return 'You\'d need to be locking it out, not in.';
        }
        if (nothingWandersInto(ctx.state.room)) {
          return ctx.free('Nothing wanders in here as it is. You save your spikes.');
        }
        ctx.put('spikes', ctx.state.room);
        ctx.state.facts.spiked = ctx.state.room;
        return 'You wedge the exits with spikes. Nothing will wander in now.';
      }
    }
  },
  mirror: {
    name: 'a hand mirror',
    words: ['mirror', 'hand'],
    look: 'You look tired.',
    on: {
      take: takeGear,
      // so does the statue garden
      use: ctx => (ctx.state.room === 'garden' ? null : 'You check your teeth.')
    }
  },
  rations: {
    name: 'some rations',
    words: ['rations', 'ration', 'food'],
    look: 'Hard cheese and \'bread\'.',
    use: 'eat',
    on: {
      take: takeGear,
      eat: ctx => {
        if (ctx.placeOf('rations') !== 'carried') {
          return ctx.free("You aren't carrying those.");
        }
        ctx.put('rations', 'nowhere');
        heal(ctx, 6);
        return 'You eat the rations. Some bland, bland rations.';
      }
    }
  },
  crowbar: {
    name: 'a crowbar',
    words: ['crowbar', 'bar'],
    look: 'A crowbar. It opens most things.',
    use: 'open',
    on: { take: takeGear }
  }
} satisfies Record<(typeof GEAR)[number], CaveThing>;

function wedged({ facts, room }: CaveState): boolean {
  return facts.spiked === room;
}

function takeGear(ctx: CaveCtx): string | null {
  if (!handsAreFull(ctx) || ctx.placeOf(ctx.direct!) === 'carried') {
    return null;
  }
  ctx.interrupt(); // or "take all" would say so for every one of them
  return ctx.free('Your hands are full. You\'d have to drop something first.');
}

function throwOil(ctx: CaveCtx): string | null {
  const target = ctx.indirect;
  if (ctx.placeOf('oil') !== 'carried') {
    return null;
  }
  if (!target) {
    return ctx.ask('Throw it at what?', 'throw oil at');
  }
  const foe = ALL_MONSTERS.find(id => id === target);
  if (!foe || (foe === 'chest' && ctx.state.facts.upperCave.mimic !== 'awake')) {
    return null;
  }
  ctx.put('oil', 'nowhere');
  if (!torchIsLit(ctx)) {
    return 'The flask smashes. With no flame to light it, you just make a mess.';
  }
  return wound(ctx, foe, ctx.roll('4d6'), 'The flask smashes, and your torch does the rest.');
}
