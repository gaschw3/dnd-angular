// Building blocks for spell-effects.ts: overlays, classes, motes, particles, projectiles, words and sounds.
// Every lasting effect registers an ending, so casting again restarts it and Dispel Magic can end them all.
// Only loaded along with spell-effects, on the first cast; the looks are in src/styles/eggs.scss.

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';

export const DURATION_MS = 10000;
const FADE_MS = 800;

export interface Point {
  x: number;
  y: number;
}

const endings = new Map<string, () => void>();

// where the pointer was last seen, for effects that aim at it
export let pointer: Point = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
window.addEventListener('pointermove', event => (pointer = { x: event.clientX, y: event.clientY }), { passive: true });

export const still = prefersReducedMotion;

export function pick<T>(options: readonly T[]): T {
  return options[Math.floor(Math.random() * options.length)];
}

export function roll(count: number, sides: number): number {
  return Array.from({ length: count }, () => Math.ceil(Math.random() * sides)).reduce((sum, die) => sum + die, 0);
}

export function main(): HTMLElement | null {
  return document.querySelector<HTMLElement>('main');
}

// the middle of the spell's card if it's on screen, otherwise the middle of the screen
export function centreOf(card: HTMLElement | null): Point {
  const screen = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  if (!card || card.tagName === 'MAIN') {
    return screen;
  }
  const rect = card.getBoundingClientRect();
  const top = Math.max(rect.top, 0);
  const bottom = Math.min(rect.bottom, window.innerHeight);
  return bottom > top ? { x: rect.left + rect.width / 2, y: (top + bottom) / 2 } : screen;
}

export function restart(key: string, start: () => () => void, durationMs: number): void {
  endings.get(key)?.();
  const stop = start();
  const timer = setTimeout(end, durationMs);
  function end() {
    clearTimeout(timer);
    endings.delete(key);
    stop();
  }
  endings.set(key, end);
}

export function endEffect(key: string): void {
  endings.get(key)?.();
}

export function endAll(): void {
  [...endings.values()].forEach(end => end());
}

// fades from wherever the effect's own animation has got to; swapping that animation for a CSS fade would restart it,
// so a one-shot sweep or flash that had already finished would flash once more mid-screen
export function fadeOut(el: Element): void {
  const animation = el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], {
    duration: still() ? 1 : FADE_MS,
    easing: 'ease-in',
    fill: 'forwards'
  });
  animation.finished.then(
    () => el.remove(),
    () => el.remove()
  );
}

export function overlay(className: string, durationMs: number, setup?: (el: HTMLElement) => (() => void) | void): void {
  restart(
    className,
    () => {
      const el = document.createElement('div');
      el.className = `egg-overlay ${className}`;
      document.body.append(el);
      const teardown = setup?.(el);
      return () => {
        teardown?.();
        fadeOut(el);
      };
    },
    durationMs
  );
}

// a line of text that fades in over the page; className decides where and how it looks
export function words(className: string, text: string, durationMs: number): void {
  overlay(`egg-words ${className}`, durationMs, el => {
    el.textContent = text;
  });
}

export function pageClass(className: string, durationMs: number): void {
  elementClass(document.documentElement, className, durationMs);
}

export function elementClass(el: HTMLElement | null, className: string, durationMs: number): void {
  if (!el) {
    return;
  }
  restart(
    className,
    () => {
      el.classList.add(className);
      return () => el.classList.remove(className);
    },
    durationMs
  );
}

// an overlay that keeps --egg-x and --egg-y on the pointer
export function followPointer(className: string, durationMs: number): void {
  overlay(className, durationMs, el => {
    const follow = () => {
      el.style.setProperty('--egg-x', `${pointer.x}px`);
      el.style.setProperty('--egg-y', `${pointer.y}px`);
    };
    follow();
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  });
}

// lights or objects that trail the pointer; each eases toward it at its own pace, circling it when orbit > 0
// placed with the translate property rather than transform, so a class that animates scale grows them where they are
// (scale applies on top of transform, which would scale the offset and send them flying in from the corner)
// spin speeds up the circling; wander sends each one darting about the pointer, up to that many pixels off, like a fly
export interface MoteOptions {
  spin?: number;
  wander?: number;
}

export function motes(
  key: string,
  count: number,
  moteClass: string,
  orbit: number,
  pace: number,
  durationMs = DURATION_MS,
  { spin = 1, wander = 0 }: MoteOptions = {}
): void {
  restart(
    key,
    () => {
      const calm = still();
      const els = Array.from({ length: count }, (_, index) => {
        const el = document.createElement('div');
        el.className = moteClass;
        document.body.append(el);
        const angle = (index / count) * Math.PI * 2;
        return { el, x: pointer.x, y: pointer.y, angle, pace: pace + index * 0.025, dx: 0, dy: 0 };
      });

      let frame = 0;
      const step = (time: number) => {
        for (const mote of els) {
          const radius = calm ? 0 : orbit;
          // a new heading now and then
          if (wander && !calm && Math.random() < 0.06) {
            mote.dx = (Math.random() - 0.5) * 2 * wander;
            mote.dy = (Math.random() - 0.5) * 2 * wander;
          }
          const turn = mote.angle + (time / 700) * spin;
          const goalX = pointer.x + Math.cos(turn) * radius + mote.dx;
          const goalY = pointer.y + Math.sin(turn) * radius + mote.dy;
          mote.x += (goalX - mote.x) * (calm ? 1 : mote.pace);
          mote.y += (goalY - mote.y) * (calm ? 1 : mote.pace);
          mote.el.style.translate = `${mote.x}px ${mote.y}px`;
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);

      return () => {
        cancelAnimationFrame(frame);
        els.forEach(mote => fadeOut(mote.el));
      };
    },
    durationMs
  );
}

// little glyphs that drift down the screen (or up, with egg-rise), spread across the first half of the duration;
// each takes between fallMs and twice that to cross
export function particles(className: string, glyphs: readonly string[], count: number, durationMs: number, fallMs = 3000): void {
  overlay(`egg-particles ${className}`, durationMs, el => {
    for (let index = 0; index < count; index++) {
      const bit = document.createElement('span');
      bit.className = 'egg-particle';
      bit.textContent = pick(glyphs);
      bit.style.left = `${Math.random() * 96}%`;
      bit.style.setProperty('--egg-drift', `${Math.round(Math.random() * 120 - 60)}px`);
      bit.style.animationDelay = `${Math.round(Math.random() * durationMs * 0.5)}ms`;
      bit.style.animationDuration = `${Math.round(fallMs + Math.random() * fallMs)}ms`;
      el.append(bit);
    }
  });
}

// something flies from one point to another, rising by arc pixels on the way; resolves when it lands
// bigger on bigger screens, where the usual size looks small
export function projectile(className: string, from: Point, to: Point, durationMs: number, arc = 0): Promise<void> {
  const el = document.createElement('div');
  el.className = `egg-projectile ${className}`;
  document.body.append(el);
  // each class's margins put its head on the point it's flying through, so turn and grow it about the head
  const { marginLeft, marginTop } = getComputedStyle(el);
  el.style.transformOrigin = `${-parseFloat(marginLeft)}px ${-parseFloat(marginTop)}px`;
  const size = window.matchMedia('(min-width: 992px)').matches ? 1.4 : 1;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - arc };
  const at = (point: Point) => ({ transform: `translate(${point.x}px, ${point.y}px) rotate(${angle}rad) scale(${size})` });
  // held at the end, so it can't flash back to the corner before it's removed
  const flight = el.animate([at(from), at(middle), at(to)], {
    duration: still() ? 1 : durationMs,
    easing: 'ease-in',
    fill: 'forwards'
  });
  return flight.finished.then(
    () => el.remove(),
    () => el.remove()
  );
}

// sparks flung outward from a point, each in one of the colours given, or any colour at all
export function burst(className: string, at: Point, count: number, colours?: readonly string[]): void {
  overlay(`egg-sparks ${className}`, 1400, el => {
    for (let index = 0; index < count; index++) {
      const spark = document.createElement('span');
      const angle = Math.random() * Math.PI * 2;
      const reach = 60 + Math.random() * 160;
      spark.className = 'egg-spark-bit';
      spark.style.left = `${at.x}px`;
      spark.style.top = `${at.y}px`;
      spark.style.setProperty('--egg-dx', `${Math.round(Math.cos(angle) * reach)}px`);
      spark.style.setProperty('--egg-dy', `${Math.round(Math.sin(angle) * reach)}px`);
      spark.style.setProperty('--egg-spark', colours ? pick(colours) : `hsl(${Math.floor(Math.random() * 360)} 90% 65%)`);
      el.append(spark);
    }
  });
}

// glyphs that rise and spread out from a point, like hearts from the cursor
export function floaters(className: string, at: Point, glyphs: readonly string[], count: number, durationMs: number): void {
  overlay(`egg-floaters ${className}`, durationMs, el => {
    for (let index = 0; index < count; index++) {
      const bit = document.createElement('span');
      bit.className = 'egg-floater';
      bit.textContent = pick(glyphs);
      bit.style.left = `${at.x}px`;
      bit.style.top = `${at.y}px`;
      bit.style.setProperty('--egg-dx', `${Math.round(Math.random() * 160 - 80)}px`);
      bit.style.animationDelay = `${Math.round(Math.random() * durationMs * 0.4)}ms`;
      el.append(bit);
    }
  });
}

// one thing pinned to a point on the screen (a glyph, a sigil, a shape); className decides the look
export function mark(className: string, at: Point, durationMs: number, text = '', setup?: (el: HTMLElement) => void): void {
  restart(
    className,
    () => {
      const el = document.createElement('div');
      el.className = `egg-mark ${className}`;
      el.textContent = text;
      // translate rather than transform, for the same reason as motes
      el.style.translate = `${at.x}px ${at.y}px`;
      // on the page before setup, which may need to measure what it draws
      document.body.append(el);
      setup?.(el);
      return () => fadeOut(el);
    },
    durationMs
  );
}

// a short burst where something lands
export function impact(className: string, at: Point): void {
  const el = document.createElement('div');
  el.className = `egg-impact ${className}`;
  // translate rather than transform, for the same reason as motes
  el.style.translate = `${at.x}px ${at.y}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 700);
}

// lines drawn over the whole screen: lightning, cracks
export function strokes(className: string, paths: readonly Point[][], durationMs: number): void {
  overlay(className, durationMs, el => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    for (const path of paths) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('points', path.map(point => `${Math.round(point.x)},${Math.round(point.y)}`).join(' '));
      svg.append(line);
    }
    el.append(svg);
  });
}

// a jagged path from one point to another, wandering up to jitter pixels sideways
export function jagged(from: Point, to: Point, segments: number, jitter: number): Point[] {
  return Array.from({ length: segments + 1 }, (_, index) => {
    const along = index / segments;
    const wander = index === 0 || index === segments ? 0 : (Math.random() - 0.5) * 2 * jitter;
    const angle = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
    return {
      x: from.x + (to.x - from.x) * along + Math.cos(angle) * wander,
      y: from.y + (to.y - from.y) * along + Math.sin(angle) * wander
    };
  });
}

// turns <main> about the middle of the screen, so what you were reading stays in view
let clearTurnTimer = 0;

export function turnPage(degrees: number, durationMs: number): void {
  const page = main();
  if (!page) {
    return;
  }
  const flipMs = 900;
  restart(
    'egg-turn',
    () => {
      clearTimeout(clearTurnTimer);
      const middle = window.innerHeight / 2 - page.getBoundingClientRect().top;
      page.style.transformOrigin = `50% ${middle}px`;
      page.style.transition = still() ? '' : `transform ${flipMs}ms cubic-bezier(0.5, -0.3, 0.4, 1.3)`;
      page.style.setProperty('--egg-turn', `${degrees}deg`);
      page.classList.add('egg-turned');
      return () => {
        page.classList.remove('egg-turned');
        // once it has turned back
        clearTurnTimer = window.setTimeout(() => {
          page.style.transformOrigin = '';
          page.style.transition = '';
          page.style.removeProperty('--egg-turn');
        }, flipMs);
      };
    },
    durationMs
  );
}

// headings turn to runes, then translate themselves back letter by letter
const RUNES = [...'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ'];

export function runes(selector: string, durationMs: number): void {
  restart(
    'egg-runes',
    () => {
      const nodes: Text[] = [];
      document.querySelectorAll(selector).forEach(heading => {
        const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          nodes.push(walker.currentNode as Text);
        }
      });
      const originals = nodes.map(node => node.nodeValue ?? '');
      // track what we last wrote so Angular updating a reused node (e.g. selecting another spell) isn't overwritten
      const lastWritten = [...originals];
      const scrambled = originals.map(text => [...text].map(char => (char.trim() ? pick(RUNES) : char)));
      const begun = performance.now();
      const hold = durationMs * 0.3;
      let frame = 0;
      const step = (time: number) => {
        const progress = Math.max(0, Math.min(1, (time - begun - hold) / (durationMs - hold)));
        nodes.forEach((node, index) => {
          if (node.nodeValue !== lastWritten[index]) {
            return;
          }
          const letters = [...originals[index]];
          const shown = Math.floor(letters.length * progress);
          const next = letters.slice(0, shown).join('') + scrambled[index].slice(shown).join('');
          node.nodeValue = next;
          lastWritten[index] = next;
        });
        if (progress < 1) {
          frame = requestAnimationFrame(step);
        }
      };
      frame = requestAnimationFrame(step);
      return () => {
        cancelAnimationFrame(frame);
        nodes.forEach((node, index) => {
          if (node.nodeValue === lastWritten[index]) {
            node.nodeValue = originals[index];
          }
        });
      };
    },
    durationMs + 100
  );
}

// Silence: no tones or voices while it lasts
let hushed = false;

export function hush(durationMs: number): void {
  restart(
    'egg-hush',
    () => {
      hushed = true;
      if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
      }
      return () => (hushed = false);
    },
    durationMs
  );
}

// prefer natural / cloud English voices over the robotic OS defaults (loaded lazily on some browsers)
const NOVELTY_VOICE = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|espeak|good news|jester|organ|trinoids|whisper|wobble|zarvox)\b/i;
// browsers don't say which voices are male, so go by the names of the usual ones
// (Edge's natural voices, Chrome's "Google UK English Male", Windows' built-in, and the Mac's)
const MALE_VOICE =
  /\b(male|andrew|brian|christopher|davis|eric|guy|jason|roger|steffan|tony|ryan|thomas|william|liam|connor|david|mark|george|james|daniel|alex|aaron|arthur|fred|gordon|oliver|rishi)\b/i;
let preferredVoice: SpeechSynthesisVoice | null | undefined;

function voiceScore(voice: SpeechSynthesisVoice): number {
  const name = voice.name;
  const lang = voice.lang.toLowerCase();
  if (!lang.startsWith('en') || NOVELTY_VOICE.test(name)) {
    return -1;
  }
  let score = 0;
  if (/\bnatural\b/i.test(name)) {
    score += 100;
  } else if (/^google\b/i.test(name)) {
    score += 85;
  } else if (/\b(neural|premium|enhanced|siri)\b/i.test(name)) {
    score += 75;
  } else if (!voice.localService) {
    score += 50;
  }
  if (lang === 'en-us' || lang === 'en-gb') {
    score += 10;
  }
  if (voice.default) {
    score += 2;
  }
  return score;
}

// the best voice, or the best male one when asked (the best of any if there's no male voice);
// only the usual choice is remembered
function pickVoice(male = false): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  if (!voices.length) {
    return null;
  }
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    let score = voiceScore(voice);
    if (male && score >= 0 && MALE_VOICE.test(voice.name)) {
      score += 1000;
    }
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  if (!male) {
    preferredVoice = best;
  }
  return best;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => {
    preferredVoice = undefined;
    pickVoice();
  });
}

// names the voices get wrong, respelled for the ear only (the words on screen keep the real spelling);
// browsers ignore pronunciation markup, so a phonetic spelling is the one thing that works everywhere
const SAY_AS: readonly [RegExp, string][] = [[/\bCaius\b/g, 'Kaius'],[/\bmook\b/g, 'muuk']];

// Firefox's speech voices are poor, so spells stay silent there (their words still show on screen)
const FIREFOX = typeof navigator !== 'undefined' && /\bfirefox\//i.test(navigator.userAgent);

export function speak(text: string, pitch = 1, rate = 1, volume = 1, male = false): void {
  if (hushed || FIREFOX || !('speechSynthesis' in window)) {
    return;
  }
  const say = (chosen: SpeechSynthesisVoice | null) => {
    if (hushed) {
      return;
    }
    const utterance = new SpeechSynthesisUtterance(SAY_AS.reduce((spoken, [name, sound]) => spoken.replace(name, sound), text));
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
    }
    utterance.pitch = pitch;
    utterance.rate = rate;
    utterance.volume = volume;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  };

  const chosen = male ? pickVoice(true) : preferredVoice !== undefined ? preferredVoice : pickVoice();
  if (chosen || speechSynthesis.getVoices().length > 0) {
    say(chosen);
    return;
  }

  // Chrome/Edge populate getVoices() asynchronously on first use; wait briefly before falling back
  let done = false;
  const finish = () => {
    if (done) {
      return;
    }
    done = true;
    clearTimeout(timer);
    speechSynthesis.removeEventListener?.('voiceschanged', finish);
    say(pickVoice(male));
  };
  const timer = window.setTimeout(finish, 200);
  speechSynthesis.addEventListener?.('voiceschanged', finish, { once: true });
}

// a plain tone that dies away, for bells and chimes
let audio: AudioContext | undefined;

export function tone(frequency: number, durationMs: number, volume = 0.15, delayMs = 0, type: OscillatorType = 'sine'): void {
  if (hushed || !('AudioContext' in window)) {
    return;
  }
  audio ??= new AudioContext();
  if (audio.state === 'suspended') {
    audio.resume().catch(() => undefined);
  }
  const start = audio.currentTime + delayMs / 1000;
  const end = start + durationMs / 1000;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(end);
}
