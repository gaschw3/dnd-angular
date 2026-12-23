import { CaveIds, CaveWorld } from './ids';
import { Ctx } from '../engine/types';
import { lightUp } from './light';
import { tagsOf } from './spell-tags';

const ANTIMAGIC_TURNS = 4;
const SCRATCHED = 'You leave a mark on the rock. Somebody might wonder about it one day.';

export const SPELLS: CaveWorld['spells'] = {
  tags: tagsOf,

  // these come before anything in the room
  byId: {
    fireball: ctx => {
      ctx.say(`In hindsight, fireball in a cave was a bold choice. You take ${ctx.roll('8d6')} fire damage.`);
      return null; // anything else here is caught in it too
    },
    maze: 'The walls shift and fold around you. You were already lost, so this changes very little.',
    'plane-shift': "The world lurches sideways and you arrive somewhere else. It's also a cave.",
    sending: 'Your message goes out into the dark and someone answers.',
    'antimagic-field': ({ state }) => {
      state.facts.antimagicUntil = state.turns + ANTIMAGIC_TURNS;
      return "The magic rushes out of the cave. It'll be back later.";
    },
    // chosen here rather than by the page effect, so the cave knows what was cast
    wish: ctx => {
      const granted = ctx.spells.get(ctx.pick([...ctx.spells.keys()].filter(id => id !== 'wish')));
      if (granted) {
        ctx.say(`You wish. The Weave mishears it as ${granted.name}.`);
        ctx.cast(granted.id);
      }
      return '';
    }
  },

  // and these are for when nothing in the room reacts
  byTag: {
    light: ctx => lightUp(ctx, 'spell', 'Light blooms from your fingertips. Something skulking in the dark retreats.'),
    dark: ({ state }) => {
      if (!state.lit) {
        return "It was already dark. This didn't help much.";
      }
      state.lit = false;
      return 'Your light is consumed in darkness.';
    },
    feather: 'You float gently to the floor you were already standing on.',
    fly: 'You rise until your head bumps the ceiling, which isn\'t far.',
    climb: 'You walk up the wall, across the ceiling, and down the other side. Eww.',
    flee: ctx => {
      if (ctx.spell?.id === 'expeditious-retreat') {
        ctx.leave('home', false);
      }
      return 'You make a tactical advance to the rear.';
    },
    teleport: 'You vanish, and reappear slightly to the left.',
    dispel: 'The magic unravels.',
    detect: 'Nothing here but rocks, water, and you.',
    reveal: 'You see the cave as it truly is. Dull.',
    path: 'You know exactly where you are. You are in a cave.',
    omen: "The answer is vague, but it doesn't sound good.",
    unlock: 'The magic can\'t find a target. Nothing happens.',
    dig: 'A rock wall parts politely to show you some more rock.',
    breathe: 'You could breathe underwater now, if that mattered.',
    water: 'Nearby puddles do as they\'re told.',
    wind: "The air swirls. It *was* getting stuffy.",
    weather: 'Somewhere far above you, it starts to rain.',
    fog: "A fog creeps in, which is terrible for visibility.",
    plants: 'A single hopeful mushroom sprouts.',
    food: "You eat lunch. Some bland, bland lunch.",
    shelter: "You create a much nicer space, but you have to come out when it ends.",
    heal: "You feel fine. You felt fine before, but now it's official.",
    ward: 'You are well protected from the rock walls.',
    charm: "There's nobody here to persuade.",
    sleep: 'There\'s nothing here to soporify.',
    fear: 'You hear skittering. Something tiny in the dark flees in terror.',
    hide: 'Nobody can see you. Nobody could see you before, either.',
    illusion: 'For a moment the cave looks much nicer.',
    speak: 'You say hello. The cave echoes it back.',
    dead: "There's nobody dead here. Yet.",
    summon: 'Nothing answers.',
    size: 'You\'re now the wrong size for this cave. You can move on after it wears off.',
    shape: 'You change shape for a while.',
    silence: "The cave's silence becomes even more oppressive.",
    time: "Time does something odd. It's hard to tell in a cave.",
    acid: "The rock hisses and pits. It'll be a while before that gets you anywhere.",
    cold: 'Frost creeps across the rock, then thinks better of it.',
    fire: 'Flames wash over the wet rock and sputter out.',
    force: 'Tiny cracks appear in the cave wall.',
    lightning: "A flash shows you the whole cave at once.",
    necrotic: 'The chill of the grave fills the cave. It fits right in.',
    poison: "A sickly mist drifts off into the dark.",
    psychic: 'You reach out for a mind and find none.',
    radiant: "For a moment shadows are dispelled.",
    thunder: 'The boom goes a long way off, then echoes back.',
    bludgeoning: SCRATCHED,
    piercing: SCRATCHED,
    slashing: SCRATCHED
  },
  otherwise: "The spell takes hold. The cave doesn't react."
};

export function antimagicHolds({ state, verb }: Ctx<CaveIds>): string | null {
  return verb === 'cast' && state.turns <= state.facts.antimagicUntil ? 'The spell fizzles in the antimagic field.' : null;
}
