// Drifting stars that link into constellations. Spell sigils draw with spell school colors/glyphs

import { PARALLAX, TAU, drawGlow, glowSprite, parallaxY, pick, rand } from './effect-utils';
import { PreparedGlyph, SCHOOL_GLYPHS, prepareSchoolGlyphs } from './school-glyphs';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const STAR_COLOR = '#dfe4ff';
const CONSTELLATION_COLOR = '#e9c46a';
const NECRO_CORE = '#05040a';
// muted bone-ash hairline rim for the monochrome eclipse sigil (no bright white bloom)
const NECRO_RIM = '#a8a0b4';

let darkHalo: HTMLCanvasElement | null = null;
function darkHaloSprite(): HTMLCanvasElement {
  if (!darkHalo) {
    darkHalo = document.createElement('canvas');
    darkHalo.width = darkHalo.height = 64;
    const g = darkHalo.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(5, 4, 10, 0.9)');
      grad.addColorStop(0.55, 'rgba(5, 4, 10, 0.55)');
      grad.addColorStop(1, 'rgba(5, 4, 10, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    }
  }
  return darkHalo;
}
const STAR_LINK_DISTANCE = 110;
const STAR_LINK_DISTANCE_SQ = STAR_LINK_DISTANCE * STAR_LINK_DISTANCE;
// only stars nearer than this depth can join constellations
const BRIGHT_DEPTH = 0.45;
// screen area (px²) per star, so big screens get as full a sky as small ones
const AREA_PER_STAR = 10000;

// sigil pacing (seconds) and side modifiers
const MAX_SIGILS = 3;
const SIGIL_DEPTH = 0.5;
const SIGIL_RING_DRAW = 2.4;
const SIGIL_GLYPH_START = 1.4;
const SIGIL_GLYPH_REVEAL = 1.6;
const SIGIL_FADE = 2;

// comet pacing (seconds between comets; lower these to preview lots of schools quickly)
const METEOR_FIRST_DELAY: readonly [number, number] = [3, 9];
const METEOR_INTERVAL: readonly [number, number] = [30, 60];

interface Star {
  x: number;
  y: number;
  // cached parallax screen y updated each frame
  sy: number;
  vx: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  depth: number;
}

interface Sigil {
  x: number;
  y: number;
  r: number;
  glyph: PreparedGlyph;
  age: number;
  life: number;
  rot: number;
  spin: number;
  sway: number;
}

interface MeteorSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  dark: boolean;
  age: number;
  life: number;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  tailLen: number;
  sinceSpark: number;
  color: string;
  // true for Necromancy: black core with a white rim
  dark: boolean;
}

export class StarsEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private scrollY = 0;
  private stars: Star[] = [];
  private brightStars: Star[] = [];
  private sigils: Sigil[] = [];
  private nextSigilAt = 0;
  private meteor: Meteor | null = null;
  private meteorSparks: MeteorSpark[] = [];
  private nextMeteor = 0;
  private glyphs: PreparedGlyph[] | null = null;

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.meteor = null;
    this.meteorSparks = [];
    this.nextMeteor = rand(METEOR_FIRST_DELAY[0], METEOR_FIRST_DELAY[1]);
    const count = Math.round(Math.min(180, Math.max(45, (w * h) / AREA_PER_STAR)));
    this.stars = Array.from({ length: count }, () => {
      const depth = rand(0.3, 1);
      const y = rand(0, h);
      return {
        x: rand(0, w),
        y,
        sy: y,
        vx: 3 * depth,
        size: 0.6 + 0.9 * depth,
        alpha: 0.35 + 0.65 * depth,
        phase: rand(0, TAU),
        speed: rand(0.5, 2),
        depth
      };
    });
    this.brightStars = this.stars.filter(s => s.depth > BRIGHT_DEPTH);
    this.glyphs ??= prepareSchoolGlyphs();
    this.sigils = [];
    this.nextSigilAt = this.time + 1.5;
  }

  draw({ ctx, dt, scrollY }: EffectFrame): void {
    this.time += dt;
    this.scrollY = scrollY;
    const { w, h, time: t } = this;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // stars drawn where parallax puts them; constellations link those on-screen positions
    for (const p of this.stars) {
      p.x += p.vx * dt;
      if (p.x > w + 4) p.x = -4;
      p.sy = parallaxY(p.y, p.depth, h, scrollY);
      const twinkle = 0.7 + 0.3 * Math.sin(t * p.speed + p.phase);
      drawGlow(ctx, p.x, p.sy, p.size, STAR_COLOR, p.alpha * twinkle);
    }

    // constellations: nearby bright stars link and unlink sometimes
    ctx.strokeStyle = CONSTELLATION_COLOR;
    ctx.lineWidth = 0.9;
    const bright = this.brightStars;
    for (let i = 0; i < bright.length; i++) {
      const a = bright[i];
      for (let j = i + 1; j < bright.length; j++) {
        const b = bright[j];
        const dx = a.x - b.x;
        const dy = a.sy - b.sy;
        const d2 = dx * dx + dy * dy;
        if (d2 > STAR_LINK_DISTANCE_SQ) continue;
        const dist = Math.sqrt(d2);
        const wave = Math.sin(t * 0.25 + (a.x + b.x) * 0.006 + (a.sy + b.sy) * 0.004);
        // each wave holds at full strength for a while, so more of the sky has a constellation showing
        const alpha = (1 - dist / STAR_LINK_DISTANCE) * 0.75 * Math.min(1, Math.max(0, wave + 0.35));
        if (alpha < 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(a.x, a.sy);
        ctx.lineTo(b.x, b.sy);
        ctx.stroke();
      }
    }

    this.drawMeteor(ctx, dt);

    this.updateSigils(dt);
    for (const s of this.sigils) {
      this.drawSigil(ctx, s);
    }

    ctx.restore();
  }

  // rare spell-school comet
  private drawMeteor(ctx: CanvasRenderingContext2D, dt: number): void {
    if (!this.meteor) {
      if ((this.nextMeteor -= dt) <= 0) {
        const right = Math.random() < 0.5;
        const speed = rand(720, 960);
        const angle = right ? rand(0.18, 0.36) : Math.PI - rand(0.18, 0.36);
        const school = pick(SCHOOL_GLYPHS);
        this.meteor = {
          x: right ? rand(-20, this.w * 0.25) : rand(this.w * 0.75, this.w + 20),
          y: rand(this.h * 0.06, this.h * 0.34),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: rand(1.3, 1.75),
          tailLen: rand(420, 620),
          sinceSpark: 0,
          color: school.glow ? '#05040a' : school.color,
          dark: !!school.glow
        };
      }
    } else {
      const m = this.meteor;
      m.age += dt;
      if (m.age >= m.life) {
        this.meteor = null;
        this.nextMeteor = rand(METEOR_INTERVAL[0], METEOR_INTERVAL[1]);
      } else {
        m.x += m.vx * dt;
        m.y += m.vy * dt;

        const u = m.age / m.life;
        const fade = Math.min(1, u / 0.14) * Math.pow(1 - u, 1.15);
        const speed = Math.hypot(m.vx, m.vy);
        const ux = m.vx / speed;
        const uy = m.vy / speed;
        const len = m.tailLen * Math.min(1, u / 0.22) * (1 - u * 0.25);
        const tx = m.x - ux * len;
        const ty = m.y - uy * len;

        // shed stardust (or dark void-flecks for necromancy) along the wake
        if ((m.sinceSpark += dt) >= 0.024 && fade > 0.2) {
          m.sinceSpark = 0;
          this.meteorSparks.push({
            x: m.x - ux * rand(8, 36) + rand(-9, 9),
            y: m.y - uy * rand(8, 36) + rand(-9, 9),
            vx: -m.vx * 0.05 + rand(-24, 24),
            vy: -m.vy * 0.05 + rand(-16, 28),
            size: rand(1.8, 3.8),
            color: m.dark ? m.color : Math.random() < 0.8 ? m.color : '#ffffff',
            dark: m.dark,
            age: 0,
            life: rand(0.75, 1.4)
          });
        }

        ctx.save();
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(m.x, m.y);

        if (m.dark) {
          // necromancy: weird eclipse comet - black coma + white hairline rim
          ctx.globalCompositeOperation = 'source-over';
          const cr = 56 * (0.7 + 0.3 * fade);
          ctx.globalAlpha = fade * 0.82;
          ctx.drawImage(darkHaloSprite(), m.x - cr, m.y - cr, cr * 2, cr * 2);

          const voidGrad = ctx.createLinearGradient(tx, ty, m.x, m.y);
          voidGrad.addColorStop(0, 'rgba(5, 4, 10, 0)');
          voidGrad.addColorStop(0.45, 'rgba(5, 4, 10, 0.72)');
          voidGrad.addColorStop(1, NECRO_CORE);

          const rimGrad = ctx.createLinearGradient(tx, ty, m.x, m.y);
          rimGrad.addColorStop(0, `${NECRO_RIM}00`);
          rimGrad.addColorStop(0.5, `${NECRO_RIM}88`);
          rimGrad.addColorStop(1, NECRO_RIM);

          ctx.strokeStyle = voidGrad;
          ctx.globalAlpha = fade * 0.55;
          ctx.lineWidth = 28;
          ctx.stroke();

          ctx.strokeStyle = rimGrad;
          ctx.globalAlpha = fade * 0.42;
          ctx.lineWidth = 14.5;
          ctx.stroke();

          ctx.strokeStyle = voidGrad;
          ctx.globalAlpha = fade * 0.96;
          ctx.lineWidth = 11.5;
          ctx.stroke();

          ctx.fillStyle = NECRO_CORE;
          ctx.strokeStyle = NECRO_RIM;
          ctx.lineWidth = 1.2;
          ctx.globalAlpha = fade;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 9, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = fade * 0.6;
          ctx.stroke();
        } else {
          const auraGrad = ctx.createLinearGradient(tx, ty, m.x, m.y);
          auraGrad.addColorStop(0, `${m.color}00`);
          auraGrad.addColorStop(0.45, `${m.color}99`);
          auraGrad.addColorStop(1, m.color);

          const coreGrad = ctx.createLinearGradient(tx, ty, m.x, m.y);
          coreGrad.addColorStop(0, `${m.color}00`);
          coreGrad.addColorStop(0.6, m.color);
          coreGrad.addColorStop(0.94, '#ffffff');
          coreGrad.addColorStop(1, '#ffffff');

          ctx.strokeStyle = auraGrad;
          ctx.globalAlpha = fade * 0.4;
          ctx.lineWidth = 28;
          ctx.stroke();

          ctx.globalAlpha = fade * 0.76;
          ctx.lineWidth = 12;
          ctx.stroke();

          ctx.strokeStyle = coreGrad;
          ctx.globalAlpha = fade;
          ctx.lineWidth = 4.2;
          ctx.stroke();

          // bright school-tinted comet
          const coma = glowSprite(m.color, true);
          const cr = 60 * (0.7 + 0.3 * fade);
          ctx.globalAlpha = fade * 0.7;
          ctx.drawImage(coma, m.x - cr, m.y - cr, cr * 2, cr * 2);
          drawGlow(ctx, m.x, m.y, 7.5, m.color, fade);

          const flare = 32 * fade * (0.8 + 0.25 * Math.sin(this.time * 18));
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = fade * 0.9;
          ctx.beginPath();
          ctx.moveTo(m.x - flare, m.y);
          ctx.lineTo(m.x + flare, m.y);
          ctx.moveTo(m.x, m.y - flare * 0.85);
          ctx.lineTo(m.x, m.y + flare * 0.85);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (this.meteorSparks.length) {
      this.meteorSparks = this.meteorSparks.filter(s => (s.age += dt) < s.life);
      for (const s of this.meteorSparks) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const rem = 1 - s.age / s.life;
        if (s.dark) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = s.color;
          ctx.strokeStyle = NECRO_RIM;
          ctx.lineWidth = 0.75;
          ctx.globalAlpha = rem * 0.9;
          ctx.beginPath();
          ctx.arc(s.x, s.y, Math.max(0.8, s.size * rem * 1.1), 0, TAU);
          ctx.fill();
          ctx.globalAlpha = rem * 0.45;
          ctx.stroke();
          ctx.restore();
        } else {
          const twinkle = 0.65 + 0.35 * Math.sin(this.time * 16 + s.x);
          drawGlow(ctx, s.x, s.y, s.size * rem, s.color, rem * 0.85 * twinkle);
        }
      }
    }
  }

  private updateSigils(dt: number): void {
    for (const s of this.sigils) {
      s.age += dt;
      s.rot += s.spin * dt;
    }
    this.sigils = this.sigils.filter(s => s.age < s.life);

    if (this.sigils.length < MAX_SIGILS && this.time >= this.nextSigilAt) {
      const sigil = this.spawnSigil();
      if (sigil) {
        this.sigils.push(sigil);
      }
      this.nextSigilAt = this.time + rand(4, 8);
    }
  }

  private spawnSigil(): Sigil | null {
    const { w, h, glyphs } = this;
    if (!glyphs?.length) {
      return null;
    }
    // never show the same school twice at once
    const active = new Set(this.sigils.map(s => s.glyph));
    const free = glyphs.filter(g => !active.has(g));
    const glyph = free[Math.floor(Math.random() * free.length)] ?? glyphs[0];

    const r = w < 768 ? rand(24, 34) : rand(32, 48);
    const top = 70 + r;
    const bottom = Math.max(top + 1, h - r - 16);
    const scrollOffset = this.scrollY * SIGIL_DEPTH * PARALLAX;

    // a few tries to find a spot clear of the other sigils
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = r + 16 + Math.random() * Math.max(1, w - 2 * r - 32);
      const y = top + Math.random() * (bottom - top) + scrollOffset;
      const clear = this.sigils.every(s => Math.hypot(s.x - x, s.y - y) > (s.r + r) * 1.5);
      if (clear) {
        return {
          x,
          y,
          r,
          glyph,
          age: 0,
          life: rand(10, 13),
          rot: rand(0, TAU),
          spin: rand(0.1, 0.25) * (Math.random() < 0.5 ? 1 : -1),
          sway: rand(0, TAU)
        };
      }
    }
    return null;
  }

  private drawSigil(ctx: CanvasRenderingContext2D, s: Sigil): void {
    const { school, path, cx, cy, unit } = s.glyph;
    const dark = !!school.glow;
    const fade = Math.min(1, s.age / SIGIL_FADE, (s.life - s.age) / SIGIL_FADE) * 0.85;
    const ring = Math.min(1, s.age / SIGIL_RING_DRAW);
    const reveal = Math.max(0, Math.min(1, (s.age - SIGIL_GLYPH_START) / SIGIL_GLYPH_REVEAL));
    const pulse = Math.sin(this.time * 1.2 + s.sway);
    const r = s.r;
    const sy = s.y - this.scrollY * SIGIL_DEPTH * PARALLAX;

    ctx.save();
    ctx.translate(s.x, sy);

    if (dark) {
      // dark disc dimming stars behind the sigil (no white glow)
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.85;
      ctx.drawImage(darkHaloSprite(), -r * 1.65, -r * 1.65, r * 3.3, r * 3.3);
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.35;
      ctx.drawImage(glowSprite(school.color, true), -r * 1.7, -r * 1.7, r * 3.4, r * 3.4);
    }

    // rings and tick marks draw themselves in as the sigil appears
    ctx.rotate(s.rot);
    const strokeRings = () => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU * ring);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, -TAU * ring, true);
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 24 && k / 24 <= ring; k++) {
        const a = (k * TAU) / 24;
        const outer = k % 3 ? 0.9 : 0.97;
        ctx.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
        ctx.lineTo(Math.cos(a) * r * outer, Math.sin(a) * r * outer);
      }
      ctx.stroke();
    };
    if (dark) {
      // black rings with a thin white hairline edge
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = NECRO_RIM;
      ctx.globalAlpha = fade * 0.42;
      ctx.lineWidth = 2.4;
      strokeRings();
      ctx.strokeStyle = NECRO_CORE;
      ctx.globalAlpha = Math.min(1, fade * 1.15);
      ctx.lineWidth = 1.4;
      strokeRings();
    } else {
      ctx.strokeStyle = school.color;
      ctx.globalAlpha = fade;
      ctx.lineWidth = 1.1;
      strokeRings();
    }

    ctx.rotate(-s.rot + Math.sin(this.time * 0.6 + s.sway) * 0.07);
    if (reveal > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84 * reveal + 0.01, 0, TAU);
      ctx.clip();
      const scale = r * 0.58 * unit;
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      if (dark) {
        // as above
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = NECRO_RIM;
        ctx.globalAlpha = fade * (0.36 + 0.14 * pulse);
        ctx.lineWidth = 1.8 / scale;
        ctx.stroke(path);
        ctx.fillStyle = NECRO_CORE;
        ctx.globalAlpha = Math.min(1, fade * 1.15);
        ctx.fill(path);
      } else {
        ctx.globalAlpha = fade * (0.7 + 0.3 * pulse);
        ctx.fillStyle = school.color;
        ctx.fill(path);
      }
      ctx.restore();
    }
    ctx.restore();

    // a single dot orbiting the outer ring
    const orbit = this.time * 1.4 + s.sway;
    const ox = s.x + Math.cos(orbit) * r * 1.06;
    const oy = sy + Math.sin(orbit) * r * 1.06;
    if (dark) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = NECRO_CORE;
      ctx.strokeStyle = NECRO_RIM;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = fade * 0.9;
      ctx.beginPath();
      ctx.arc(ox, oy, 2.4, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade * 0.55;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, ox, oy, 1.4, school.color, fade);
    }
  }
}
