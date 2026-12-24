// Cosmetic versions of a few spells, cast by clicking a spell's name, from the 404 cave, or with
// cast() in the console. Loaded on the first cast; the pieces are in effect-kit.ts, the looks in src/styles/eggs.scss.

import { Injector } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { faFeatherPointed } from '@fortawesome/free-solid-svg-icons';
import { filter } from 'rxjs/operators';

import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { SCHOOL_GLYPHS } from 'src/app/effects/particles/effects/school-glyphs';
import { ThemeService } from 'src/app/shared/services/theme.service';
import { CASTABLE_SPELLS, CastableSpell, isCastable } from './castable-spells';
import {
  DURATION_MS,
  Point,
  burst,
  centreOf,
  elementClass,
  endAll,
  endEffect,
  fadeOut,
  floaters,
  followPointer,
  hush,
  impact,
  jagged,
  main,
  mark,
  motes,
  overlay,
  pageClass,
  particles,
  pick,
  pointer,
  projectile,
  restart,
  roll,
  runes,
  speak,
  still,
  strokes,
  tone,
  turnPage,
  words
} from './effect-kit';

// built from src/styles/eggs.scss ("inject": false in angular.json)
const EGGS_CSS = 'eggs.css';

const AUGURIES =['Weal', 'Woe', 'Weal and woe', 'Nothing'];
const MOCKERIES = [
  'Your spellbook is written in crayon.',
  'You\'re as dense as my auntie\'s fruit cake.',
  'You have a face for the Message cantrip.',
  'What are you gonna do for a face when the monkey wants its ass back?',
  'If you were any more inbred, you\'d be a sandwich.',
  'You couldn\'t get laid if you crawled up a chicken.',
  'Come stand closer so I look prettier.',
  'You make me wish I could cast Blindness on myself.',
  'Yo momma\'s so fat she takes up 9 squares on the battlemap.',
  "You're like a dragon, except shit.",
  "My time of not taking you seriously is really coming to a middle!",
  "Get away from the mirrors. We need those.",
  "If I was as ugly as you, I'd join the Dragon Cult for a free mask.",
  "You might not be that smart, and you might not be that pretty... Well, I guess that's it.",
  "You'd look nice in something long and flowy. Maybe a river?",
  "What do they call you? The jack of no trades?",
  "Stop moving around so much. You're shaking the peopple on the other side of the world."

];
const MESSAGES = [
  'Psst. You left your spellbook open.',
  "Psst. It's probably 'ask your DM'.",
  "Psst. You're already concentrating on something.",
  'Psst. Read the whole spell before you cast it.',
  'Psst. Behind you. ...Kidding.'
];
// Sending: twenty-five words or fewer
const SENDINGS = [
  'Caius here. Still alive. Ink prices are outrageous. Should be back within a fortnight. Reply in twenty-five words or fewer.',
  'Caius again. How fireproof is the tavern? Actually, never mind. Unrelated - do you know any clerics who can resurrect horses?.',
  'It\'s Caius. Are you still at the castle? I accidentally got invited to a royal wedding and I need someone to go as my dog.',
  'Hey, it\'s Caius. Quick update: the mission went great except I turned the king into a frog. Meet at the north gate with mounts.',
  'This is Caius. The cave has a grue. If you\'re coming, bring a torch.'
];
const WHISPERS = [
  'You shouldn\'t have read that.', 
  'Turn back.', 
  'We\'re watching you.', 
  'Something is reading over your shoulder.'
];
const MOUTH_LINES = [
  'Welcome, traveller. Mind the trap.',
  'Caius was here.',
  'Speak, friend, and enter. No, wait. Wrong door.'
];
const SUGGESTIONS = [
  'You would like to read the next spell.',
  'You feel a sudden urge to roll a d20.',
  'Surely it is time for a snack.',
  'You should tell your DM you found this.'
];
const DEAD_LINES = [
  'Ask your questions, and be quick.',
  'I don\'t know, it was dark and I didn\'t have my glasses.',
  'Look man, I was just a bandit mook. I don\'t have a last name.',
  'I\'m not sure what you mean by "the thing".',
  'What are you a cop? I don\'t know. Get a warrant'
];
const ILLUSIONS = ["Caius' Superb Spell", 'Find Spellbook', 'Sticks to Snakes', 'Detect Snacks', "Bigby's Insulting Finger"];
const DISGUISES = ["Caius' Confusing Cantrip", 'Invisible Object', 'Snakes to Sticks', 'Summon Snacks', 'Mage Finger'];
const HUNGERS = ['...hungry...', '..so cold...', '...come closer...', '...fear not...', '...we wait...'];
const ORB_COLOURS = ['#ff6b3d', '#6fd3ff', '#c6ff6b', '#ffe066', '#c58bff', '#ff6bb5'];
const ACID = ['#7dff5a', '#b6ff8a', '#3fd13a'];
const ICE = ['#ffffff', '#dff4ff', '#9fdcff'];
const GOLD = ['#fff6c8', '#ffe27a', '#ffc94d'];
// full-strength rainbow, for the scintillating and prismatic bursts
const PRISM = ['#ff2a2a', '#ff8a00', '#ffe100', '#2bff3a', '#00c8ff', '#3a4bff', '#c03aff'];

type Smite = 'banishing' | 'blinding' | 'divine' | 'searing' | 'shining' | 'staggering' | 'thunderous' | 'wrathful';

// set while Antimagic Field lasts: every cast fizzles
let antimagic = false;

// Wish never picks these: itself, or anything that ends effects or leaves the page
const UNWISHABLE: readonly CastableSpell[] = [
  'wish',
  'dispel-magic',
  'counterspell',
  'remove-curse',
  'maze',
  'expeditious-retreat',
  'command',
  'antimagic-field',
  'teleport'
];

// card is the spell's card when cast from its page, otherwise the page's <main>
type Effect = (card: HTMLElement | null, injector: Injector) => void;

// the same effect under another spell's name
const alias =
  (id: CastableSpell): Effect =>
  (card, injector) =>
    EFFECTS[id](card, injector);

const dispel: Effect = () => {
  endAll();
  overlay('egg-dispel', 700);
};

const retreat: Effect = (_, injector) => {
  pageClass('egg-retreat', 400);
  setTimeout(() => (history.length > 1 ? history.back() : injector.get(Router).navigateByUrl('/')), 350);
};

const EFFECTS: Readonly<Record<CastableSpell, Effect>> = {
  'acid-splash': card => {
    const target = centreOf(card);
    impact('egg-acid-burst', target);
    burst('egg-acid', target, 20, ACID);
  },
  alarm: () => {
    overlay('egg-alarm', 3000);
    tone(1320, 220, 0.12, 0, 'triangle');
    tone(1320, 220, 0.12, 320, 'triangle');
  },
  'animate-objects': () => pageClass('egg-animated', 6000),
  'antimagic-field': () => castAntimagicField(),
  'arcane-eye': () => motes('egg-arcane-eye', 1, 'egg-mote egg-eye', 0, 0.05),
  'armor-of-agathys': card => elementClass(card, 'egg-rimed', 8000),
  'arms-of-hadar': card => strokes('egg-vines egg-tentacles egg-hadar', tendrilsFrom(centreOf(card), 10, 0.3, 24), 2600),
  augury: () => words('egg-augury', pick(AUGURIES), 2600),
  bane: () => overlay('egg-bane', 6000),
  'banishing-smite': card => smite(card, 'banishing'),
  banishment: card => elementClass(card, 'egg-banished', 6000),
  barkskin: card => elementClass(card, 'egg-barkskin', 8000),
  'bigbys-hand': card => castBigbysHand(card),
  bless: () => overlay('egg-bless', 6000),
  'blinding-smite': card => smite(card, 'blinding'),
  blink: card => elementClass(card, 'egg-blink', 6000),
  'burning-hands': () => overlay('egg-burning-hands', 1300),
  'call-lightning': () => {
    const x = pointer.x;
    lightning({ x: x + (Math.random() - 0.5) * 200, y: 0 }, { x, y: window.innerHeight });
  },
  'chain-lightning': card => castChainLightning(card),
  'charm-person': () => floaters('egg-hearts', { ...pointer }, ['♥', '♡', '❤'], 14, 3000),
  // a ghostly hand reaches up from the bottom of the screen and grips the card
  'chill-touch': card => {
    const target = centreOf(card);
    const reach = (el: HTMLElement) => el.style.setProperty('--egg-reach', `${Math.round(target.y - window.innerHeight)}px`);
    mark('egg-chill-hand', { x: target.x, y: window.innerHeight }, 2400, '🖐', reach);
    setTimeout(() => elementClass(card, 'egg-chilled', 3000), 700);
  },
  'chromatic-orb': card => {
    const colour = pick(ORB_COLOURS);
    const target = centreOf(card);
    document.documentElement.style.setProperty('--egg-orb', colour);
    projectile('egg-orb', { x: 0, y: window.innerHeight }, target, 700, 220).then(() => impact('egg-orb-burst', target));
  },
  'cloud-of-daggers': () => motes('egg-cloud-of-daggers', 4, 'egg-mote egg-dagger', 34, 0.2),
  'color-spray': () => overlay('egg-color-spray', 1100),
  command: (card, injector) => {
    const [word, act] = pick<[string, () => void]>([
      ['HALT', () => pageClass('egg-time-stop', 2500)],
      ['FLEE', () => retreat(card, injector)],
      ['GROVEL', () => pageClass('egg-grovel', 2500)],
      ['APPROACH', () => window.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' })]
    ]);
    words('egg-command', word, 1600);
    setTimeout(act, 500);
  },
  'comprehend-languages': () => runes('main :is(h1, h2, h3)', 3000),
  'cone-of-cold': card => castConeOfCold(card),
  confusion: () => pageClass('egg-confused', 4000),
  captivate: alias('enthrall'),
  // a volley of conjured steel bolts fanning across the screen
  'conjure-barrage': card => {
    const target = centreOf(card);
    const count = 18;
    const spread = Math.min(window.innerHeight * 0.7, 520);
    for (let index = 0; index < count; index++) {
      const from = { x: -40 - Math.random() * 40, y: target.y + (Math.random() - 0.5) * 90 };
      const to = { x: window.innerWidth + 120, y: target.y + (Math.random() - 0.5) * spread };
      const delay = index * 38 + Math.random() * 25;
      const duration = 260 + Math.random() * 110;
      setTimeout(() => {
        projectile('egg-barrage-bolt', from, to, duration);
        if (index % 3 === 0) {
          setTimeout(() => elementClass(card, 'egg-hit', 140), duration * 0.45);
        }
      }, delay);
    }
  },
  'continual-flame': (card, injector) => castContinualFlame(card, injector),
  counterspell: dispel,
  // either a brief shower, or the page dries out
  'create-or-destroy-water': () => {
    if (Math.random() < 0.5) {
      particles('egg-rain', ['│', '|', '╎'], 50, 4000, 600);
    } else {
      pageClass('egg-parched', 4000);
    }
  },
  'crown-of-madness': () => {
    motes('egg-crown-of-madness', 1, 'egg-mote egg-crown', 0, 0.2, 6000);
    pageClass('egg-tilted', 6000);
  },
  'dancing-lights': () => motes('egg-dancing-lights', 4, 'egg-mote', 26, 0.04),
  darkness: () => followPointer('egg-darkness', DURATION_MS),
  darkvision: () => pageClass('egg-darkvision', DURATION_MS),
  'detect-evil-and-good': () => pageClass('egg-detect-evil', DURATION_MS),
  'detect-magic': () => pageClass('egg-detect-magic', DURATION_MS),
  'detect-poison-and-disease': () => pageClass('egg-detect-poison', DURATION_MS),
  'disguise-self': card => castDisguiseSelf(card),
  disintegrate: card => elementClass(card, 'egg-disintegrate', 6000),
  'dispel-magic': dispel,
  'dissonant-whispers': () => {
    const whisper = pick(WHISPERS);
    words('egg-whisper egg-dissonant', whisper, 3500);
    speak(whisper, 0.7, 1.3, 0.05);
    pageClass('egg-tremor', 500);
  },
  'divine-smite': card => smite(card, 'divine'),
  druidcraft: () => particles('egg-druidcraft', ['🍃', '🌸', '🌿', '🍂', '🌼'], 18, 7000),
  earthquake: () => pageClass('egg-quake', 2500),
  'eldritch-blast': card => {
    const target = centreOf(card);
    strokes('egg-beam egg-eldritch-beam', [jagged({ x: 0, y: target.y - 60 }, target, 6, 6)], 700);
    impact('egg-night-burst', target);
    shove(card, 60);
  },
  'enlarge-reduce': card => elementClass(card, Math.random() < 0.5 ? 'egg-enlarge' : 'egg-reduce', DURATION_MS),
  enthrall: card => castEnthrall(card),
  entangle: () => {
    overlay('egg-entangle', 7000);
    strokes('egg-vines', reachingPaths(18, 0.3, 22), 7000);
  },
  'erupting-earth': () => {
    particles('egg-earth egg-rise', ['●', '▲', '■', '◆'], 26, 1600, 700);
    pageClass('egg-quake', 700);
  },
  'evards-black-tentacles': () => strokes('egg-vines egg-tentacles egg-hadar', tendrilsFrom({ ...pointer }, 12, 0.35, 30), 6000),
  'expeditious-retreat': retreat,
  'faerie-fire': card => {
    card?.style.setProperty('--egg-faerie', pick(['#b57bff', '#6fb6ff', '#7dff9a']));
    elementClass(card, 'egg-faerie-fire', DURATION_MS);
  },
  fear: () => castFear(),
  'feather-fall': card => elementClass(card, 'egg-feather-fall', 6000),
  'feign-death': alias('play-dead'),
  'fire-bolt': card => {
    const target = centreOf(card);
    projectile('egg-fire-bolt', { x: 0, y: window.innerHeight * 0.8 }, target, 450).then(() => impact('egg-fire-burst', target));
  },
  fireball: () => {
    overlay('egg-fireball', 900);
    pageClass('egg-tremor', 600);
  },
  'flame-strike': card => {
    const target = centreOf(card);
    overlay('egg-flame-strike', 1400, el => el.style.setProperty('--egg-x', `${target.x}px`));
    setTimeout(() => {
      impact('egg-fire-burst egg-big-burst', target);
      pageClass('egg-tremor', 500);
    }, 250);
  },
  'flaming-sphere': () => motes('egg-flaming-sphere', 1, 'egg-mote egg-flame egg-sphere', 0, 0.03),
  fly: card => elementClass(card, 'egg-fly', DURATION_MS),
  'fog-cloud': () => overlay('egg-fog', 8000),
  friends: () => {
    pageClass('egg-friends', 6000);
    particles('egg-hearts egg-rise', ['♥', '♡'], 14, 6000);
  },
  'gaseous-form': card => elementClass(card, 'egg-gaseous', 8000),
  gate: alias('plane-shift'),
  'glyph-of-warding': card => castGlyphOfWarding(card),
  goodberry: () => particles('egg-berries', ['🫐', '🍇', '🍒'], 12, 3000, 2000),
  // the whole page, where Invisibility is only the card
  'greater-invisibility': () => pageClass('egg-greater-invisible', DURATION_MS),
  guidance: () => words('egg-guidance', `+1d4 (${roll(1, 4)})`, 2400),
  'guiding-bolt': card => {
    const target = centreOf(card);
    projectile('egg-guiding-bolt', { x: 0, y: window.innerHeight * 0.25 }, target, 500).then(() => {
      impact('egg-radiant-burst', target);
      elementClass(card, 'egg-glimmer', 5000);
    });
  },
  'gust-of-wind': card => elementClass(card, 'egg-gust', 3000),
  // thin thorns shot in from the top left, a moment apart
  'hail-of-thorns': card => {
    const target = centreOf(card);
    const count = 8 + Math.floor(Math.random() * 3);
    for (let index = 0; index < count; index++) {
      const from = { x: Math.random() * window.innerWidth * 0.3 - 40, y: Math.random() * window.innerHeight * 0.2 - 40 };
      const to = { x: target.x + (Math.random() - 0.5) * 160, y: target.y + (Math.random() - 0.5) * 80 };
      setTimeout(() => projectile('egg-thorn', from, to, 320).then(() => elementClass(card, 'egg-hit', 150)), index * 70);
    }
  },
  'healing-word': () => {
    words('egg-heal', `+${roll(2, 4) + 3} HP`, 2400);
    particles('egg-sparkles egg-rise', ['✦', '✧', '+'], 12, 2400);
  },
  'heat-metal': card => elementClass(card, 'egg-heat', 8000),
  'hellish-rebuke': card => {
    impact('egg-fire-burst', centreOf(card));
    elementClass(card, 'egg-rebuked', 1800);
  },
  heroism: card => {
    elementClass(card, 'egg-heroic', 6000);
    [523, 659, 784, 1047].forEach((frequency, index) => tone(frequency, index === 3 ? 900 : 260, 0.1, index * 180, 'triangle'));
  },
  hex: card => mark('egg-sigil egg-hex', headerOf(card), 5000, '', markedEye),
  'hold-person': card => elementClass(card, 'egg-held', 4000),
  'hunger-of-hadar': () => {
    followPointer('egg-hunger', 8000);
    words('egg-whisper egg-dissonant', pick(HUNGERS), 4000);
  },
  'hunters-mark': card => mark('egg-sigil egg-hunters-mark', headerOf(card), 5000, '', markedEye),
  'hypnotic-pattern': () => pageClass('egg-hypnotic', DURATION_MS),
  'ice-knife': card => {
    const target = centreOf(card);
    projectile('egg-ice-knife', { x: 0, y: window.innerHeight * 0.35 }, target, 450).then(() => {
      impact('egg-frost-burst', target);
      burst('egg-ice-shards', target, 18, ICE);
    });
  },
  'ice-storm': () => {
    overlay('egg-frost', 4000);
    particles('egg-hail', ['●', '•', '◦'], 60, 4000, 700);
    pageClass('egg-tremor', 1200);
  },
  'illusory-script': () => runes('main p', 4000),
  'inflict-wounds': card => {
    impact('egg-wound-burst', centreOf(card));
    elementClass(card, 'egg-withered', 3500);
  },
  'insect-plague': () => motes('egg-insect-plague', 16, 'egg-mote egg-bug', 0, 0.14, 8000, { wander: 80 }),
  invisibility: card => elementClass(card, 'egg-invisible', DURATION_MS),
  jump: card => elementClass(card, 'egg-jump', 1200),
  levitate: card => elementClass(card, 'egg-levitate', DURATION_MS),
  light: () => overlay('egg-light', DURATION_MS),
  'lightning-arrow': card => {
    const target = centreOf(card);
    projectile('egg-arrow', { x: 0, y: window.innerHeight / 2 }, target, 450).then(() => {
      lightning({ x: target.x + (Math.random() - 0.5) * 160, y: 0 }, target);
    });
  },
  'lightning-bolt': () => {
    const y = pointer.y;
    lightning({ x: 0, y }, { x: window.innerWidth, y });
  },
  'mage-hand': () => motes('egg-mage-hand', 1, 'egg-mote egg-hand', 0, 0.08),
  'magic-missile': card => castMissiles(card, 3),
  'magic-mouth': card => {
    const line = pick(MOUTH_LINES);
    mark('egg-mouth', centreOf(card), 4000, '👄');
    words('egg-whisper', `“${line}”`, 4000);
    speak(line, 0.9, 0.95);
  },
  'major-image': () => overlay('egg-major-image', 2600),
  maze: (_, injector) => injector.get(Router).navigateByUrl('/cave'),
  'melfs-minute-meteors': () => motes('egg-melfs-minute-meteors', 6, 'egg-mote egg-meteor', 36, 0.12),
  message: () => words('egg-whisper', pick(MESSAGES), 4000),
  'mind-sliver': () => pageClass('egg-mind-sliver', 900),
  'mind-spike': () => pageClass('egg-mind-spike', 700),
  'minor-illusion': () => castMinorIllusion(),
  'mirror-image': card => castMirrorImage(card),
  'misty-step': card => elementClass(card, 'egg-misty-step', 6000),
  moonbeam: () => followPointer('egg-moonbeam', DURATION_MS),
  'ottos-irresistible-dance': () => castDance(),
  'phantasmal-killer': () => castPhantasmalKiller(),
  'plane-shift': (_, injector) => {
    overlay('egg-plane-shift', 900);
    // swap while the flash hides it
    setTimeout(() => injector.get(ThemeService).shuffleTheme(), 150);
  },
  'poison-spray': card => mark('egg-poison-cloud', centreOf(card), 2200),
  'power-word-kill': card => {
    words('egg-command egg-kill', 'DIE.', 1600);
    setTimeout(() => elementClass(card, 'egg-dead', 5000), 400);
  },
  'power-word-stun': () => {
    words('egg-command', 'STUN.', 1600);
    pageClass('egg-time-stop', 2500);
  },
  prestidigitation: () => {
    document.documentElement.style.setProperty('--egg-hue', String(Math.floor(Math.random() * 360)));
    pageClass('egg-tint', DURATION_MS);
  },
  'prismatic-spray': card => castPrismaticSpray(card),
  'produce-flame': () => motes('egg-produce-flame', 1, 'egg-mote egg-flame', 0, 0.25),
  pyrotechnics: () => castPyrotechnics(),
  // a streak of cold light hits the card, then the frost creeps in
  'ray-of-frost': card => {
    const target = centreOf(card);
    projectile('egg-frost-ray', { x: 0, y: window.innerHeight * 0.45 }, target, 380).then(() => {
      impact('egg-frost-burst', target);
      overlay('egg-frost', 4000);
    });
  },
  'ray-of-sickness': card => {
    const target = centreOf(card);
    strokes('egg-beam egg-sickly-beam', [[{ x: 0, y: target.y + 80 }, target]], 700);
    elementClass(card, 'egg-queasy', 3000);
  },
  'remove-curse': dispel,
  'reverse-gravity': () => turnPage(180, DURATION_MS),
  reposition: alias('misty-step'),
  'rope-trick': card => castRopeTrick(card),
  'sacred-flame': card => {
    const target = centreOf(card);
    projectile('egg-sacred-flame', { x: target.x, y: -40 }, target, 450).then(() => impact('egg-radiant-burst', target));
  },
  sanctuary: card => elementClass(card, 'egg-sanctuary', 8000),
  // three beams of fire from the left edge, one after another
  'scorching-ray': card => {
    const target = centreOf(card);
    [0.3, 0.55, 0.8].forEach((height, index) => {
      setTimeout(() => {
        strokes('egg-beam egg-scorching-beam', [[{ x: 0, y: window.innerHeight * height }, target]], 600);
        impact('egg-fire-burst', target);
        elementClass(card, 'egg-hit', 200);
      }, index * 220);
    });
  },
  'searing-smite': card => smite(card, 'searing'),
  'secret-missive': alias('illusory-script'),
  'see-invisibility': () => pageClass('egg-see-invisible', DURATION_MS),
  // read out in a man's voice (Caius), and left up long enough to finish
  sending: () => {
    const message = pick(SENDINGS);
    words('egg-sending', message, 9000);
    speak(message, 1, 1.2, 1, true);
  },
  'shape-water': () => castShapeWater(),
  shatter: card => {
    const from = centreOf(card);
    const cracks = Array.from({ length: 9 }, (_, index) => {
      const angle = (index / 9) * Math.PI * 2 + Math.random() * 0.5;
      const reach = 180 + Math.random() * 260;
      return jagged(from, { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach }, 6, 18);
    });
    strokes('egg-shatter', cracks, 2500);
    pageClass('egg-tremor', 400);
  },
  shield: card => elementClass(card, 'egg-shielded', 6000),
  shillelagh: card => castShillelagh(card),
  'shining-smite': card => smite(card, 'shining'),
  'shocking-grasp': () => {
    motes('egg-shocking-grasp', 3, 'egg-mote egg-spark', 12, 0.35, 3000);
    pageClass('egg-tremor', 300);
  },
  // a muffled bubble around the cursor, and no sounds from any spell while it lasts
  silence: () => {
    followPointer('egg-silence', 8000);
    hush(8000);
  },
  // the page drifts off; once it has settled, the first mouse move wakes it
  sleep: () => {
    pageClass('egg-asleep', 12000);
    particles('egg-zzz egg-rise', ['z', 'Z', 'Zz'], 10, 12000);
    restart(
      'egg-sleep-wake',
      () => {
        const wake = () => {
          endEffect('egg-asleep');
          endEffect('egg-particles egg-zzz egg-rise');
          endEffect('egg-sleep-wake');
          // brightens back over a second rather than snapping awake
          pageClass('egg-waking', 1000);
        };
        const arming = window.setTimeout(() => window.addEventListener('pointermove', wake, { once: true }), 2500);
        return () => {
          clearTimeout(arming);
          window.removeEventListener('pointermove', wake);
        };
      },
      12000
    );
  },
  'sleet-storm': () => {
    overlay('egg-frost', 6000);
    particles('egg-rain egg-sleet', ['╱', '/', '·'], 70, 6000, 700);
  },
  'sorcerous-burst': card => castSorcerousBurst(card),
  'spare-the-dying': card => heartbeat(card, 4),
  'speak-with-dead': card => {
    const line = pick(DEAD_LINES);
    mark('egg-skull', centreOf(card), 4000, '💀');
    words('egg-whisper egg-dissonant', `“${line}”`, 4000);
    speak(line, 0.7, 0.9);
  },
  'spider-climb': () => overlay('egg-spider', 5000, el => el.style.setProperty('--egg-x', `${Math.round(10 + Math.random() * 80)}%`)),
  'spike-growth': () => castSpikeGrowth(),
  'spirit-guardians': () => motes('egg-spirit-guardians', 6, 'egg-mote egg-guardian', 70, 0.05),
  'spiritual-weapon': () => motes('egg-spiritual-weapon', 1, 'egg-mote egg-weapon', 0, 0.06),
  'staggering-smite': card => smite(card, 'staggering'),
  'starry-wisp': () => motes('egg-starry-wisp', 1, 'egg-mote egg-star', 0, 0.15),
  'steel-wind-strike': alias('iron-wind-strike'),
  // Crown of Madness' tilt, with a red eye over the cursor instead of the crown
  'stoke-fury': () => {
    motes('egg-stoke-fury', 1, 'egg-mote egg-fury', 0, 0.2, 6000);
    pageClass('egg-tilted', 6000);
  },
  'stinking-cloud': () => overlay('egg-fog egg-stinking', 8000),
  'storm-of-vengeance': alias('tempest'),
  suggestion: () => {
    const line = pick(SUGGESTIONS);
    words('egg-suggestion', line, 4500);
    speak(line, 0.8, 0.85, 0.6);
  },
  sunbeam: () => followPointer('egg-sunbeam', 6000),
  sunburst: () => {
    overlay('egg-sunburst', 1400);
    pageClass('egg-tremor', 500);
  },
  'tashas-hideous-laughter': () => {
    pageClass('egg-laughing', 5000);
    particles('egg-laughter egg-rise', ['HA', 'HA HA', 'hee', 'HAH', 'ha'], 16, 5000);
  },
  'tashas-mind-whip': alias('mind-spike'),
  telekinesis: card => castTelekinesis(card),
  // off to a random spell's page (one that can be cast, so there's something to try there)
  teleport: (_, injector) => {
    overlay('egg-plane-shift', 900);
    setTimeout(() => injector.get(Router).navigateByUrl(`/spells/${pick(CASTABLE_SPELLS)}`), 250);
  },
  'tensers-floating-disk': () => motes('egg-tensers-floating-disk', 1, 'egg-mote egg-disk', 0, 0.06),
  thaumaturgy: () => pageClass('egg-tremor', 1200),
  'thorn-whip': card => castThornWhip(card),
  thunderclap: () => {
    overlay('egg-thunderclap', 900);
    pageClass('egg-quake', 400);
    thunder();
  },
  'thunderous-smite': card => smite(card, 'thunderous'),
  thunderwave: card => {
    overlay('egg-thunderwave', 800);
    thunder();
    elementClass(card, 'egg-shoved', 700);
  },
  'tidal-wave': alias('great-wave'),
  // 1d4 + 1 rounds, a little over a second each
  'time-stop': () => pageClass('egg-time-stop', (roll(1, 4) + 1) * 1200),
  // one low bell: a church bell's partials over a D (hum, strike, minor third, fifth, octave and above),
  // the hum ringing longest, and the strike doubled a hair sharp so it wavers as it dies away
  'toll-the-dead': () => {
    pageClass('egg-tolled', 3000);
    const partials: [number, number, number][] = [
      [73.4, 0.14, 4500],
      [146.8, 0.12, 3800],
      [147.6, 0.06, 3800],
      [174.6, 0.08, 3200],
      [221, 0.05, 2500],
      [293.7, 0.06, 2200],
      [367, 0.03, 1500]
    ];
    partials.forEach(([frequency, volume, durationMs]) => tone(frequency, durationMs, volume));
  },
  'true-strike': card => {
    const target = centreOf(card);
    mark('egg-crosshair', target, 1500);
    setTimeout(() => {
      impact('egg-radiant-burst', target);
      elementClass(card, 'egg-hit', 250);
    }, 1000);
  },
  tsunami: alias('great-wave'),
  'vicious-mockery': () => {
    const insult = pick(MOCKERIES);
    words('egg-mockery', insult, 3500);
    speak(insult, 1.3, 1.05);
  },
  'wall-of-fire': () => {
    overlay('egg-wall-of-fire', 6000);
    particles('egg-embers egg-rise', ['•', '✦', '•'], 30, 6000, 1600);
  },
  'water-breathing': alias('air-bubble'),
  wish: (card, injector) => {
    const id = pick(CASTABLE_SPELLS.filter(spell => !UNWISHABLE.includes(spell)));
    EFFECTS[id](card, injector);
  },
  'witch-bolt': card => castWitchBolt(card),
  'word-of-radiance': () => {
    impact('egg-radiant-ring', { ...pointer });
    burst('egg-radiant', { ...pointer }, 18, GOLD);
  },
  'wrathful-smite': card => smite(card, 'wrathful'),

  // homebrew spells
  'air-bubble': () => particles('egg-bubbles egg-rise', ['○', '◯', '°'], 22, 6000),
  'become-fire': card => elementClass(card, 'egg-become-fire', 8000),
  'become-stone': card => elementClass(card, 'egg-become-stone', 8000),
  'become-water': card => elementClass(card, 'egg-become-water', 8000),
  'become-wind': card => elementClass(card, 'egg-become-wind', 8000),
  brilliance: () => overlay('egg-light egg-brilliance', DURATION_MS),
  // three snowballs, landing around the middle of the card
  'caius-blizzard-barrage': card => {
    const centre = centreOf(card);
    [0, 1, 2].forEach(index => {
      const target = { x: centre.x + (Math.random() - 0.5) * 240, y: centre.y + (Math.random() - 0.5) * 120 };
      setTimeout(() => {
        projectile('egg-snowball', { x: 0, y: window.innerHeight }, target, 650, 260).then(() => impact('egg-snow-burst', target));
      }, index * 220);
    });
    particles('egg-snow', ['❄', '❅', '•'], 30, 7000, 5000);
  },
  'caius-caustic-quarrel': card => {
    const target = centreOf(card);
    projectile('egg-quarrel', { x: 0, y: window.innerHeight * 0.4 }, target, 500).then(() => {
      impact('egg-acid-burst', target);
      elementClass(card, 'egg-hit', 250);
    });
  },
  'caius-earthen-embrace': card => {
    pageClass('egg-tremor', 800);
    elementClass(card, 'egg-sunk', 5000);
  },
  'caius-searing-stream': () => overlay('egg-searing-stream', 1400, el => el.style.setProperty('--egg-y', `${pointer.y}px`)),
  'caius-swift-sword': () => motes('egg-caius-swift-sword', 1, 'egg-mote egg-weapon egg-swift', 0, 0.1),
  'cause-fear': alias('fear'),
  'consult-the-storm': () => storm(5000),
  crackle: () => {
    const bolts = [0, 1, 2].map(() => {
      const x = Math.random() * window.innerWidth;
      return jagged({ x: x + (Math.random() - 0.5) * 200, y: 0 }, { x, y: window.innerHeight * (0.5 + Math.random() * 0.5) }, 10, 35);
    });
    strokes('egg-lightning egg-crackle', bolts, 1200);
  },
  'definitely-not-dead': card => {
    elementClass(card, 'egg-dead', 5000);
    restart(
      'egg-definitely-not-dead',
      () => {
        const timer = window.setTimeout(() => words('egg-whisper', '(definitely not dead)', 2500), 4300);
        return () => clearTimeout(timer);
      },
      4400
    );
  },
  'detect-otherworldly-influence': () => pageClass('egg-detect-otherworldly', DURATION_MS),
  'dimensional-slash': () => {
    const { x, y } = pointer;
    strokes('egg-slash', [[{ x: x - 320, y: y - 220 }, { x: x + 320, y: y + 220 }]], 1600);
  },
  'dryads-kiss': (card, injector) => {
    EFFECTS.entangle(card, injector);
    particles('egg-petals', ['🌸', '🌼', '🌺'], 14, 7000);
  },
  'dust-cyclone': () => motes('egg-dust-cyclone', 12, 'egg-mote egg-dust', 44, 0.25, 6000, { spin: 4 }),
  'eldritch-rift': () => {
    overlay('egg-entangle egg-eldritch', 7000);
    strokes('egg-vines egg-tentacles', reachingPaths(10, 0.42, 36), 7000);
  },
  'esoteric-orb': card => prismaticOrb(card),
  'ethereal-stutter': alias('blink'),
  fall: () => turnPage(pick([90, -90]), 4000),
  'flaming-crescendo': alias('heat-metal'),
  fling: card => elementClass(card, 'egg-flung', 2600),
  'force-dart': card => castMissiles(card, 1),
  'force-push': card => shove(card, pointer.x < centreOf(card).x ? 70 : -70),
  'frost-shuriken': card => {
    const target = centreOf(card);
    projectile('egg-shuriken', { x: 0, y: window.innerHeight * 0.3 }, target, 500).then(() => impact('egg-frost-burst', target));
  },
  'glistening-barb': card => {
    const target = centreOf(card);
    projectile('egg-barb', { x: 0, y: window.innerHeight * 0.6 }, target, 500).then(() => impact('egg-acid-burst', target));
  },
  'great-wave': () => {
    overlay('egg-great-wave', 2600);
    pageClass('egg-tremor', 900);
  },
  haywire: () => pageClass('egg-haywire', 3000),
  'holy-flame': () => followPointer('egg-holy-flame', 6000),
  // fades out before it arrives, being imaginary
  'illusory-dart': card => projectile('egg-missile egg-illusory', { x: 0, y: window.innerHeight / 2 }, centreOf(card), 700),
  'iron-wind-strike': card => {
    const { x, y } = centreOf(card);
    const slashes = [-2, -1, 0, 1, 2].map(row => [
      { x: x - 220, y: y - 120 + row * 45 },
      { x: x + 220, y: y + 40 + row * 45 }
    ]);
    strokes('egg-slash egg-iron-wind', slashes, 1400);
    elementClass(card, 'egg-hit', 600);
  },
  'lesser-earthquake': () => pageClass('egg-quake', 900),
  'lesser-image': alias('minor-illusion'),
  'lightning-tendril': card => strokes('egg-lightning egg-tendril', [jagged(centreOf(card), { ...pointer }, 8, 16)], 600),
  'minor-drain': card => projectile('egg-drain', centreOf(card), { ...pointer }, 800),
  'night-shard': card => {
    const target = centreOf(card);
    projectile('egg-night-shard', { x: 0, y: window.innerHeight * 0.7 }, target, 550).then(() => impact('egg-night-burst', target));
  },
  'personal-blessing': alias('bless'),
  'play-dead': card => elementClass(card, 'egg-dead', 5000),
  'power-word-nap': (card, injector) => {
    words('egg-command', 'NAP.', 1600);
    EFFECTS.sleep(card, injector);
  },
  'prismatic-bolt': card => prismaticOrb(card),
  'prismatic-flash': alias('color-spray'),
  'rain-of-fire': () => particles('egg-embers', ['•', '✦', '•', '❋'], 40, 7000, 1800),
  'reflection-of-dancing-blades': alias('cloud-of-daggers'),
  'scintillating-bolt': card => prismaticOrb(card),
  'scintillating-spray': card => burst('egg-vivid-sparks', centreOf(card), 48, PRISM),
  'shielding-hands': alias('shield'),
  'sky-omen': () => castSkyOmen(),
  tempest: () => storm(DURATION_MS),
  'time-dilate': alias('time-stop'),
  'time-jaunt': alias('time-stop'),
  // the cursor vanishes up your sleeve for a few seconds
  wristpocket: () => {
    impact('egg-poof', { ...pointer });
    pageClass('egg-pocketed', 4000);
  }
};

// false when the spell has no effect
// the looks (eggs.css) load with the first cast, and straight away after that; if they fail to load, nothing happens
export function castSpell(id: string, injector: Injector, origin?: Element | null): boolean {
  if (!isCastable(id)) {
    return false;
  }
  loadStylesheet(EGGS_CSS).subscribe({ next: () => cast(id, injector, origin), error: () => undefined });
  return true;
}

// procedural effect for spells fabricated by the cave's Spell Engine: school sigil + damage-colored burst
export function castInventedSpell(school: string, damage: string, origin?: Element | null): void {
  loadStylesheet(EGGS_CSS).subscribe({
    next: () => {
      if (antimagic) {
        words('egg-whisper', 'The spell fizzles in the antimagic field.', 2500);
        return;
      }
      const card = origin?.closest<HTMLElement>('.card') ?? main();
      const target = centreOf(card);
      const palette = INVENTED_PALETTES[damage] ?? GOLD;
      const glyph = SCHOOL_GLYPHS.find(entry => entry.name === school);
      const sigilColor = glyph?.glow ?? glyph?.color ?? palette[0];

      mark('egg-sigil egg-glyph egg-invented-sigil', target, 900, '', el => {
        el.style.setProperty('--egg-sigil', sigilColor);
        schoolGlyph(el, school);
      });
      burst('egg-vivid-sparks egg-invented-burst', target, 32, palette);

      if (damage === 'lightning') {
        lightning({ x: target.x, y: -20 }, target);
      } else if (damage === 'thunder' || damage === 'bludgeoning' || damage === 'force') {
        thunder();
        elementClass(card, 'egg-hit', 300);
      } else if (damage === 'psychic' || damage === 'necrotic') {
        tone(damage === 'psychic' ? 320 : 95, 500, 0.14, 0, 'sine');
      } else {
        elementClass(card, 'egg-hit', 300);
      }
    },
    error: () => undefined
  });
}

const INVENTED_PALETTES: Readonly<Record<string, readonly string[]>> = {
  acid: ACID,
  bludgeoning: ['#d9b88c', '#b88f5e', '#f0dec2'],
  cold: ICE,
  fire: ['#ff6b3d', '#ffae42', '#ffe066'],
  force: ['#9b8cff', '#c5b8ff', '#6a5aff'],
  lightning: ['#8be9ff', '#ffffff', '#38c7ff'],
  necrotic: ['#a87fff', '#d9ccff', '#5d3f99'],
  piercing: ['#d8dce6', '#ff6e7f', '#9ba4b8'],
  poison: ['#63e674', '#b8ff6b', '#2ca84f'],
  psychic: ['#e57cff', '#ff99d6', '#a05cff'],
  radiant: GOLD,
  slashing: ['#eef3ff', '#b8c4db', '#ff7b8a'],
  thunder: ['#8bb6ff', '#d6e6ff', '#4f7bd9']
};

function cast(id: CastableSpell, injector: Injector, origin?: Element | null): void {
  if (antimagic) {
    words('egg-whisper', 'The spell fizzles in the antimagic field.', 2500);
    return;
  }
  // cast from a spell's page it acts on that spell's card; from the cave or console, on the whole page
  EFFECTS[id](origin?.closest<HTMLElement>('.card') ?? main(), injector);
}

// vines or tentacles reaching in from the edges of the screen: wavy paths, each curling at the tip
// reach is how far in they get, as a share of the screen's shorter side; wave is how far they sway, in pixels
function reachingPaths(count: number, reach: number, wave: number): Point[][] {
  const width = window.innerWidth;
  const height = window.innerHeight;
  return Array.from({ length: count }, (_, index) => {
    // round the four edges in turn, starting a little off screen so the base never shows
    const edge = index % 4;
    const along = Math.random();
    const start = [
      { x: along * width, y: -20 },
      { x: width + 20, y: along * height },
      { x: along * width, y: height + 20 },
      { x: -20, y: along * height }
    ][edge];
    const inward = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][edge] + (Math.random() - 0.5) * 0.8;
    return tendril(start, inward, Math.min(width, height) * reach * (0.6 + Math.random() * 0.6), wave);
  });
}

function lightning(from: Point, to: Point): void {
  overlay('egg-lightning-flash', 500);
  strokes('egg-lightning', [jagged(from, to, 12, 40)], 700);
}

// darts from the left edge, a moment apart, and the card flinches as each lands
function castMissiles(card: HTMLElement | null, count: number): void {
  const target = centreOf(card);
  Array.from({ length: count }, (_, index) => index).forEach(index => {
    const from = { x: 0, y: window.innerHeight * (count === 1 ? 0.5 : 0.2 + index * 0.3) };
    setTimeout(() => {
      projectile('egg-missile', from, target, 550, 60 - index * 60).then(() => {
        impact('egg-missile-burst', target);
        elementClass(card, 'egg-hit', 250);
      });
    }, index * 160);
  });
}

// an orb that cycles through colours on the way, then bursts into sparks
function prismaticOrb(card: HTMLElement | null): void {
  const target = centreOf(card);
  projectile('egg-orb egg-prismatic', { x: 0, y: window.innerHeight }, target, 800, 160).then(() => burst('egg-vivid-sparks', target, 36, PRISM));
}

// darkness and rain, with lightning now and then
function storm(durationMs: number): void {
  overlay('egg-storm', durationMs, () => {
    let timer = 0;
    const strike = () => {
      const x = Math.random() * window.innerWidth;
      lightning({ x: x + (Math.random() - 0.5) * 240, y: 0 }, { x, y: window.innerHeight * (0.6 + Math.random() * 0.4) });
      timer = window.setTimeout(strike, 1200 + Math.random() * 1800);
    };
    timer = window.setTimeout(strike, 600);
    return () => clearTimeout(timer);
  });
  particles('egg-rain', ['│', '|', '╎'], 70, durationMs, 600);
}

// Caius' feather, enormous and faint, across the sky
function castSkyOmen(): void {
  overlay('egg-sky-omen', 7000, el => {
    const [width, height, , , path] = faFeatherPointed.icon;
    el.append(svgShape(Array.isArray(path) ? path.join(' ') : path, `0 0 ${width} ${height}`));
  });
}

// the page trembles and leans away from the pointer
function castFear(): void {
  const page = main();
  if (!page) {
    return;
  }
  restart(
    'egg-afraid',
    () => {
      const lean = () => {
        const away = (window.innerWidth / 2 - pointer.x) / (window.innerWidth / 2);
        page.style.setProperty('--egg-lean', `${Math.round(away * 30)}px`);
      };
      lean();
      window.addEventListener('pointermove', lean);
      document.documentElement.classList.add('egg-afraid');
      return () => {
        window.removeEventListener('pointermove', lean);
        document.documentElement.classList.remove('egg-afraid');
        page.style.removeProperty('--egg-lean');
      };
    },
    6000
  );
}

// a copy of one of the table's rows, renamed, slipped into the list for a few seconds
function castMinorIllusion(): void {
  const rows = [...document.querySelectorAll<HTMLTableRowElement>('main tbody tr')];
  if (!rows.length) {
    words('egg-whisper', "For a moment you see something that isn't there.", 3000);
    return;
  }
  restart(
    'egg-minor-illusion',
    () => {
      const fake = pick(rows).cloneNode(true) as HTMLTableRowElement;
      fake.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      fake.classList.add('egg-illusion');
      fake.setAttribute('aria-hidden', 'true');
      fake.inert = true;
      if (fake.cells[0]) {
        fake.cells[0].textContent = pick(ILLUSIONS);
      }
      pick(rows).before(fake);
      return () => fadeOut(fake);
    },
    6000
  );
}

// two see-through copies of the card drift out to either side of it
function castMirrorImage(card: HTMLElement | null): void {
  if (!card) {
    return;
  }
  restart(
    'egg-mirror-image',
    () => {
      const rect = card.getBoundingClientRect();
      const images = [-1, 1].map(side => {
        const image = card.cloneNode(true) as HTMLElement;
        image.removeAttribute('id');
        image.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        image.classList.add('egg-mirror-image');
        image.setAttribute('aria-hidden', 'true');
        image.inert = true;
        // inline, since the card's own class (Bootstrap's .card) also sets position
        image.style.position = 'absolute';
        image.style.top = `${rect.top + window.scrollY}px`;
        image.style.left = `${rect.left + window.scrollX}px`;
        image.style.width = `${rect.width}px`;
        image.style.height = `${rect.height}px`;
        image.style.setProperty('--egg-side', String(side));
        document.body.append(image);
        return image;
      });
      return () => images.forEach(fadeOut);
    },
    DURATION_MS
  );
}

// one tendril of reachingPaths or tendrilsFrom: a wavy path from start, heading inward, that curls at the tip
function tendril(start: Point, inward: number, length: number, wave: number): Point[] {
  const steps = 40;
  const phase = Math.random() * Math.PI * 2;
  const across = inward + Math.PI / 2;
  const points: Point[] = Array.from({ length: steps + 1 }, (_, step) => {
    const t = step / steps;
    const sway = Math.sin(t * Math.PI * 3 + phase) * wave * t;
    return {
      x: start.x + Math.cos(inward) * length * t + Math.cos(across) * sway,
      y: start.y + Math.sin(inward) * length * t + Math.sin(across) * sway
    };
  });
  // the curl: a tightening loop that carries on from the way the tip was heading
  const curl = Math.random() < 0.5 ? 1 : -1;
  const radius = wave * 0.7;
  const tip = points[steps];
  const centre = { x: tip.x + Math.cos(inward + (curl * Math.PI) / 2) * radius, y: tip.y + Math.sin(inward + (curl * Math.PI) / 2) * radius };
  const from = inward + (curl * Math.PI) / 2 + Math.PI;
  for (let step = 1; step <= 16; step++) {
    const turn = (step / 16) * Math.PI * 1.6;
    const shrink = radius * (1 - turn / (Math.PI * 3));
    points.push({ x: centre.x + Math.cos(from + curl * turn) * shrink, y: centre.y + Math.sin(from + curl * turn) * shrink });
  }
  return points;
}

// tendrils bursting outward from one point in every direction
function tendrilsFrom(at: Point, count: number, reach: number, wave: number): Point[][] {
  const length = Math.min(window.innerWidth, window.innerHeight) * reach;
  return Array.from({ length: count }, (_, index) => {
    const outward = (index / count) * Math.PI * 2 + Math.random() * 0.4;
    return tendril(at, outward, length * (0.6 + Math.random() * 0.6), wave);
  });
}

// a wavy path from one point to another, swaying up to wave pixels either side
function wavyPath(from: Point, to: Point, wave: number): Point[] {
  const steps = 30;
  const across = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
  const phase = Math.random() * Math.PI * 2;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const t = step / steps;
    const sway = Math.sin(t * Math.PI * 3 + phase) * wave * Math.sin(t * Math.PI);
    return { x: from.x + (to.x - from.x) * t + Math.cos(across) * sway, y: from.y + (to.y - from.y) * t + Math.sin(across) * sway };
  });
}

// the card slides px pixels sideways and back (negative for left)
function shove(card: HTMLElement | null, px: number): void {
  card?.style.setProperty('--egg-push', `${px}px`);
  elementClass(card, 'egg-pushed', 1800);
}

// the eye from the Marked condition's icon, in the mark's colour (Hex, Hunter's Mark, Stoke Fury)
const MARKED_EYE =
  'M182.4 89.85c-60.9-.06-118.49 21.35-161.74 66.05v28.3C70.62 121 146.3 98.56 225.6 112.3c-76.8-.7-151.72 30.3-204.94 93.4v30.6C70.71 164.8 146.8 129.9 225.4 130.8 127.5 152.7 55.35 209.6 21.97 287 83.23 356.4 186.2 404.9 269.4 419.2c81.5 13 164 2.3 225.5-37.6v-22.7c-57.1 42.1-139.7 55-222.5 41.8-9.3-1.4-18.6-3.3-27.9-5.4 90.4 10.6 183.5-8.2 250.4-59.7v-24.2c-45.2 39.6-107.3 61.3-173 66.3 55.1-13.2 110.3-41.8 164.7-85.1l7-5.6c-13.5-18.4-28.5-37.4-41.9-52.3C392.7 159.5 315.6 112 239 95.88c-16.7-3.51-33.4-5.5-49.9-5.94-2.3 0-4.7-.1-6.7-.1zm78.9 48.45c7.3 8.6 13.3 18 18.3 27.9-13 4.9-22.3 17.5-22.3 32.2 0 19 15.4 34.4 34.4 34.4 2 0 3.9-.2 5.8-.5 4.9 54.4-10.4 111.3-36.2 145.4-43.7-59.2-50.7-172.4 0-239.4zm-46 13.2c-41.6 17.8-70.8 59.2-70.8 107.4 0 46.5 27 86.6 66.3 105.4-44.1-6.8-87.5-24.7-129.93-54.2-7.73-22.9-9.04-45.8-2.83-68.8 41.96-49.5 88.66-79.8 137.26-89.8zm117.2 14.8c34.6 15.7 69.3 41.7 103.4 79 5.1 20.8 4.2 41.5-2 62.3-37.1 24.2-74.1 41-110.7 50.5 33-20.6 55-57.3 55-99.2-4.7-37.1-21.4-73.3-45.7-92.6z';

function svgShape(d: string, viewBox: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', viewBox);
  shape.setAttribute('d', d);
  svg.append(shape);
  return svg;
}

// the middle of the card's header (title and pills), so a mark covers that rather than the text below;
// the card's centre if the header is scrolled out of sight or there isn't one
function headerOf(card: HTMLElement | null): Point {
  const header = card?.querySelector('.detail-header')?.getBoundingClientRect();
  if (!header || header.bottom < 0 || header.top > window.innerHeight) {
    return centreOf(card);
  }
  return { x: centreOf(card).x, y: header.top + header.height / 2 };
}

function markedEye(el: HTMLElement): void {
  el.append(svgShape(MARKED_EYE, '0 0 512 512'));
}

// a spell school's glyph; the glyphs share one big sheet, so each is fitted to its own box once it's on the page
function schoolGlyph(el: HTMLElement, school: string): void {
  const glyph = SCHOOL_GLYPHS.find(entry => entry.name === school);
  if (!glyph) {
    return;
  }
  const svg = svgShape(glyph.d, '0 0 1 1');
  el.append(svg);
  const box = svg.querySelector('path')?.getBBox();
  if (box) {
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  }
}

// the card thumps like a heart
function heartbeat(card: HTMLElement | null, beats: number): void {
  elementClass(card, 'egg-heartbeat', beats * 1000);
}

// a quarterstaff beside the card takes on nature's glow and sprouts, then winds up and thumps the card in a puff of leaves
function castShillelagh(card: HTMLElement | null): void {
  const target = centreOf(card);
  // the grip, placed so the head lands on the card at the end of the swing
  const grip = { x: target.x + 170, y: target.y + 140 };
  mark('egg-shillelagh', grip, 2400, '', el => {
    const staff = document.createElement('div');
    staff.className = 'egg-staff';
    el.append(staff);
  });
  // when the swing lands (90% of its 1.6s)
  setTimeout(() => {
    impact('egg-acid-burst', target);
    floaters('egg-leaves', target, ['🍃', '🌿', '🍂'], 10, 1600);
    elementClass(card, 'egg-hit', 300);
  }, 1440);
}

// a low boom, for Thunderwave, Thunderclap and Thunderous Smite
function thunder(): void {
  tone(55, 700, 0.3, 0, 'triangle');
}

// a shaft of light strikes the card from above in the smite's colour, then whatever that smite adds (Divine Smite adds nothing)
function smite(card: HTMLElement | null, kind: Smite): void {
  const target = centreOf(card);
  strokes(`egg-smite egg-smite-${kind}`, [[{ x: target.x, y: -20 }, target]], 600);
  impact(`egg-smite-burst egg-smite-${kind}`, target);
  elementClass(card, 'egg-hit', 300);
  const after: Partial<Record<Smite, () => void>> = {
    banishing: () => setTimeout(() => elementClass(card, 'egg-banished', 4000), 300),
    blinding: () => overlay('egg-blinding', 1200),
    searing: () => elementClass(card, 'egg-become-fire', 2500),
    shining: () => elementClass(card, 'egg-glimmer', 5000),
    staggering: () => elementClass(card, 'egg-stagger', 1600),
    thunderous: () => {
      pageClass('egg-quake', 400);
      thunder();
    },
    wrathful: () => {
      overlay('egg-dread', 2500);
      pageClass('egg-tremor', 1200);
    }
  };
  after[kind]?.();
}

// every effect ends, the feathers go dark, and every cast fizzles until it's over (this one included)
function castAntimagicField(): void {
  endAll();
  overlay('egg-dispel', 700);
  restart(
    'egg-antimagic-field',
    () => {
      antimagic = true;
      document.documentElement.classList.add('egg-antimagic');
      return () => {
        antimagic = false;
        document.documentElement.classList.remove('egg-antimagic');
      };
    },
    DURATION_MS
  );
}

// a giant spectral hand slides in beside the card and flicks it away
function castBigbysHand(card: HTMLElement | null): void {
  const target = centreOf(card);
  const left = card && card.tagName !== 'MAIN' ? card.getBoundingClientRect().left : target.x - 200;
  // kept far enough in from the edge of the screen to be seen whole
  mark('egg-bigby', { x: Math.max(left - 40, 80), y: target.y }, 1600, '✋');
  setTimeout(() => shove(card, 90), 550);
}

// a bolt from the card that jumps to three links on the page, one after another
function castChainLightning(card: HTMLElement | null): void {
  const hops: Point[] = [centreOf(card)];
  const links = [...document.querySelectorAll<HTMLElement>('main a')]
    .map(link => link.getBoundingClientRect())
    .filter(rect => rect.width > 0 && rect.top > 0 && rect.bottom < window.innerHeight)
    .map(rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }));
  for (let hop = 0; hop < 3; hop++) {
    const next = links.length ? links.splice(Math.floor(Math.random() * links.length), 1)[0] : undefined;
    hops.push(next ?? { x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight });
  }
  overlay('egg-lightning-flash', 500);
  strokes('egg-lightning egg-chain', hops.slice(1).map((hop, index) => jagged(hops[index], hop, 8, 24)), 1000);
}

// a cone of frost from the bottom-left corner, opening toward the card
function castConeOfCold(card: HTMLElement | null): void {
  const from = { x: 0, y: window.innerHeight };
  const target = centreOf(card);
  // conic gradients count their angles clockwise from straight up
  const angle = (Math.atan2(target.y - from.y, target.x - from.x) * 180) / Math.PI + 90;
  overlay('egg-cone-of-cold', 1500, el => {
    el.style.setProperty('--egg-x', `${from.x}px`);
    el.style.setProperty('--egg-y', `${from.y}px`);
    el.style.setProperty('--egg-angle', `${Math.round(angle)}deg`);
  });
  overlay('egg-frost', 4000);
}

// a small flame in the middle of the card that burns until you go to another page
function castContinualFlame(card: HTMLElement | null, injector: Injector): void {
  const onCard = card && card.tagName !== 'MAIN' ? card : null;
  restart(
    'egg-continual-flame',
    () => {
      const flame = document.createElement('div');
      flame.className = onCard ? 'egg-continual-flame' : 'egg-continual-flame egg-continual-corner';
      flame.setAttribute('aria-hidden', 'true');
      (onCard ?? document.body).append(flame);
      const leaving = injector
        .get(Router)
        .events.pipe(filter(event => event instanceof NavigationStart))
        .subscribe(() => endEffect('egg-continual-flame'));
      return () => {
        leaving.unsubscribe();
        fadeOut(flame);
      };
    },
    // "permanent", so long as you stay
    60 * 60 * 1000
  );
}

// everything but the card dims, as if it were the only thing worth looking at
function castEnthrall(card: HTMLElement | null): void {
  overlay('egg-enthrall', 6000, el => {
    const spot = document.createElement('div');
    const rect = card && card.tagName !== 'MAIN' ? card.getBoundingClientRect() : new DOMRect(pointer.x - 150, pointer.y - 100, 300, 200);
    spot.className = 'egg-spotlight';
    spot.style.left = `${rect.left}px`;
    spot.style.top = `${rect.top}px`;
    spot.style.width = `${rect.width}px`;
    spot.style.height = `${rect.height}px`;
    el.append(spot);
  });
}

// the page bobs along to a little tune
function castDance(): void {
  const tune = [523, 659, 784, 659, 587, 698, 880, 698];
  pageClass('egg-dancing', 6000);
  for (let beat = 0; beat < 14; beat++) {
    tone(tune[beat % tune.length], 180, 0.06, beat * 400, 'triangle');
  }
}

// the spell's heading shows another spell's name for a few seconds
function castDisguiseSelf(card: HTMLElement | null): void {
  const heading = (card ?? main())?.querySelector<HTMLElement>('h1, h2');
  if (!heading) {
    return;
  }
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  let text: Text | undefined;
  while (!text && walker.nextNode()) {
    if (walker.currentNode.nodeValue?.trim()) {
      text = walker.currentNode as Text;
    }
  }
  const node = text;
  if (!node) {
    return;
  }
  restart(
    'egg-disguise-self',
    () => {
      const original = node.nodeValue ?? '';
      const disguised = pick(DISGUISES.filter(name => name !== original.trim()));
      node.nodeValue = disguised;
      heading.classList.add('egg-disguised');
      return () => {
        // leave Angular's text alone if another spell was selected before this ended
        if (node.nodeValue === disguised) {
          node.nodeValue = original;
        }
        heading.classList.remove('egg-disguised');
      };
    },
    5000
  );
}

// a glyph on the card that goes off once the cursor comes near it
function castGlyphOfWarding(card: HTMLElement | null): void {
  const at = centreOf(card);
  restart(
    'egg-glyph-of-warding',
    () => {
      const glyph = document.createElement('div');
      glyph.className = 'egg-mark egg-sigil egg-glyph';
      glyph.style.translate = `${at.x}px ${at.y}px`;
      document.body.append(glyph);
      // an abjuration holding an evocation, so the evocation glyph sits in the middle
      schoolGlyph(glyph, 'evocation');
      // a moment to move away after casting it
      let armed = false;
      const arming = setTimeout(() => (armed = true), 1200);
      const trip = (event: PointerEvent) => {
        if (armed && Math.hypot(event.clientX - at.x, event.clientY - at.y) < 70) {
          endEffect('egg-glyph-of-warding');
          impact('egg-fire-burst egg-big-burst', at);
          pageClass('egg-tremor', 500);
        }
      };
      window.addEventListener('pointermove', trip);
      return () => {
        clearTimeout(arming);
        window.removeEventListener('pointermove', trip);
        fadeOut(glyph);
      };
    },
    20000
  );
}

// a shadow appears just behind the cursor whenever it stops moving
function castPhantasmalKiller(): void {
  restart(
    'egg-phantasmal-killer',
    () => {
      const shadow = document.createElement('div');
      shadow.className = 'egg-mark egg-killer';
      shadow.textContent = '👤';
      document.body.append(shadow);
      let timer = 0;
      const lurk = () => {
        shadow.classList.remove('egg-lurking');
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          shadow.style.translate = `${pointer.x + 40}px ${pointer.y + 10}px`;
          shadow.classList.add('egg-lurking');
        }, 900);
      };
      lurk();
      window.addEventListener('pointermove', lurk);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('pointermove', lurk);
        fadeOut(shadow);
      };
    },
    12000
  );
}

// seven bands of colour fan out from the card, up and to the right, each one's edge against the next
function castPrismaticSpray(card: HTMLElement | null): void {
  const from = centreOf(card);
  const reach = Math.hypot(window.innerWidth, window.innerHeight);
  const width = 0.16;
  const towards = (angle: number) => ({ x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach });
  const bands = Array.from({ length: 7 }, (_, index) => {
    const angle = -Math.PI / 4 + (index - 3) * width;
    return [from, towards(angle - width / 2), towards(angle + width / 2)];
  });
  strokes('egg-prismatic-spray', bands, 1200);
}

// rockets rise and burst, one after another, each in its own colour
function castPyrotechnics(): void {
  for (let index = 0; index < 6; index++) {
    setTimeout(() => {
      const at = { x: window.innerWidth * (0.15 + Math.random() * 0.7), y: window.innerHeight * (0.15 + Math.random() * 0.35) };
      projectile('egg-rocket', { x: at.x + (Math.random() - 0.5) * 80, y: window.innerHeight }, at, 500).then(() => {
        // each firework has its own key, so the next one doesn't end it early
        burst(`egg-firework egg-firework-${index}`, at, 28, [`hsl(${Math.floor(Math.random() * 360)} 95% 65%)`]);
      });
    }, index * 380);
  }
}

// a rope drops from the top of the screen, the card climbs it out of sight, then falls back down
function castRopeTrick(card: HTMLElement | null): void {
  const target = centreOf(card);
  const top = card && card.tagName !== 'MAIN' ? Math.max(card.getBoundingClientRect().top, 0) : target.y;
  overlay('egg-rope', 4500, el => {
    el.style.setProperty('--egg-x', `${Math.round(target.x)}px`);
    el.style.setProperty('--egg-y', `${Math.round(top)}px`);
  });
  setTimeout(() => elementClass(card, 'egg-rope-trick', 3800), 500);
}

// ripples spread from the cursor, and from wherever you click for a few seconds
function castShapeWater(): void {
  const ripple = (at: Point) => {
    impact('egg-ripple', at);
    setTimeout(() => impact('egg-ripple', at), 180);
  };
  ripple({ ...pointer });
  restart(
    'egg-shape-water',
    () => {
      const click = (event: PointerEvent) => ripple({ x: event.clientX, y: event.clientY });
      window.addEventListener('pointerdown', click);
      return () => window.removeEventListener('pointerdown', click);
    },
    8000
  );
}

// a burst in a random colour that, like the spell's dice, sometimes goes off again
function castSorcerousBurst(card: HTMLElement | null): void {
  const centre = centreOf(card);
  let bursts = 0;
  const go = () => {
    const at = bursts ? { x: centre.x + (Math.random() - 0.5) * 220, y: centre.y + (Math.random() - 0.5) * 140 } : centre;
    // each burst has its own key, so the next one doesn't end it early
    burst(`egg-vivid-sparks egg-sorcerous egg-sorcerous-${bursts}`, at, 30, [pick(PRISM)]);
    bursts++;
    if (bursts < 4 && Math.random() < 0.5) {
      setTimeout(go, 350);
    }
  };
  go();
}

// two rows of thorns push up from the bottom of the screen
function castSpikeGrowth(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const rows = [0, 1].map(row => {
    const points: Point[] = [{ x: -10, y: height + 10 }];
    for (let x = -10 + row * 14; x < width + 30; x += 28) {
      points.push({ x: x + 14, y: height - 18 - Math.random() * (row ? 34 : 56) }, { x: x + 28, y: height + 10 });
    }
    return points;
  });
  strokes('egg-spikes', rows, 6000);
}

// the card can be dragged around for a while, then drifts home
let clearTelekinesisTimer = 0;

function castTelekinesis(card: HTMLElement | null): void {
  if (!card || card.tagName === 'MAIN') {
    words('egg-whisper', 'Nothing here is light enough to lift. Try it on a spell’s own page.', 3500);
    return;
  }
  restart(
    'egg-telekinesis',
    () => {
      clearTimeout(clearTelekinesisTimer);
      card.style.transition = '';
      let grabbed: Point | undefined;
      let moved = { x: 0, y: 0 };
      let from = moved;
      const grab = (event: PointerEvent) => {
        grabbed = { x: event.clientX, y: event.clientY };
        from = moved;
        card.setPointerCapture(event.pointerId);
        event.preventDefault();
      };
      const drag = (event: PointerEvent) => {
        if (grabbed) {
          moved = { x: from.x + event.clientX - grabbed.x, y: from.y + event.clientY - grabbed.y };
          card.style.translate = `${moved.x}px ${moved.y}px`;
        }
      };
      const drop = () => (grabbed = undefined);
      card.classList.add('egg-telekinetic');
      card.addEventListener('pointerdown', grab);
      card.addEventListener('pointermove', drag);
      card.addEventListener('pointerup', drop);
      card.addEventListener('pointercancel', drop);
      return () => {
        card.removeEventListener('pointerdown', grab);
        card.removeEventListener('pointermove', drag);
        card.removeEventListener('pointerup', drop);
        card.removeEventListener('pointercancel', drop);
        card.classList.remove('egg-telekinetic');
        card.style.transition = still() ? '' : 'translate 0.6s ease';
        card.style.translate = '';
        clearTelekinesisTimer = window.setTimeout(() => (card.style.transition = ''), 600);
      };
    },
    DURATION_MS
  );
}

// a vine lashes in from the nearer side of the screen and tugs the card toward it
function castThornWhip(card: HTMLElement | null): void {
  const target = centreOf(card);
  const fromLeft = target.x < window.innerWidth / 2;
  const edge = { x: fromLeft ? -20 : window.innerWidth + 20, y: target.y + (Math.random() - 0.5) * 200 };
  strokes('egg-vines egg-whip', [wavyPath(edge, target, 30)], 1800);
  setTimeout(() => shove(card, fromLeft ? -50 : 50), 450);
}

// a crackling arc between the card and the cursor, following the cursor for a few seconds
function castWitchBolt(card: HTMLElement | null): void {
  overlay('egg-lightning egg-witch-bolt', 4000, el => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    svg.append(line);
    el.append(svg);
    const crackle = () => {
      const points = jagged(centreOf(card), { ...pointer }, 10, 18);
      line.setAttribute('points', points.map(point => `${Math.round(point.x)},${Math.round(point.y)}`).join(' '));
    };
    crackle();
    const timer = window.setInterval(crackle, 60);
    return () => clearInterval(timer);
  });
}
