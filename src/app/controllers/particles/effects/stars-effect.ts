// Drifting stars that link into constellations. Spell sigils draw with spell school colors/glyphs

import { PARALLAX, TAU, drawGlow, glowSprite, parallaxY, rand } from './effect-utils';
import { PreparedGlyph, prepareSchoolGlyphs } from './school-glyphs';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const STAR_COLOR = '#dfe4ff';
const CONSTELLATION_COLOR = '#e9c46a';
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

export class StarsEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private scrollY = 0;
  private stars: Star[] = [];
  private brightStars: Star[] = [];
  private sigils: Sigil[] = [];
  private nextSigilAt = 0;
  private glyphs: PreparedGlyph[] | null = null;

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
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

    this.updateSigils(dt);
    for (const s of this.sigils) {
      this.drawSigil(ctx, s);
    }

    ctx.restore();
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
    const glow = school.glow ?? school.color;
    const fade = Math.min(1, s.age / SIGIL_FADE, (s.life - s.age) / SIGIL_FADE) * 0.85;
    const ring = Math.min(1, s.age / SIGIL_RING_DRAW);
    const reveal = Math.max(0, Math.min(1, (s.age - SIGIL_GLYPH_START) / SIGIL_GLYPH_REVEAL));
    const pulse = Math.sin(this.time * 1.2 + s.sway);
    const r = s.r;
    const sy = s.y - this.scrollY * SIGIL_DEPTH * PARALLAX;

    ctx.save();
    ctx.translate(s.x, sy);

    // soft halo behind the whole sigil
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * (dark ? 0.22 : 0.35);
    ctx.drawImage(glowSprite(glow, true), -r * 1.7, -r * 1.7, r * 3.4, r * 3.4);

    // rings and tick marks draw themselves in as the sigil appears
    ctx.rotate(s.rot);
    if (dark) {
      // necromancy sigil vanishes with normal blending so use these settings
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowColor = glow;
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.6;
    } else {
      ctx.lineWidth = 1.1;
    }
    ctx.strokeStyle = school.color;
    ctx.globalAlpha = fade;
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
    ctx.shadowBlur = 0;

    ctx.rotate(-s.rot + Math.sin(this.time * 0.6 + s.sway) * 0.07);
    if (reveal > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84 * reveal + 0.01, 0, TAU);
      ctx.clip();
      ctx.globalAlpha = fade * (dark ? 1 : 0.7 + 0.3 * pulse);
      if (dark) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowColor = glow;
        ctx.shadowBlur = 7 + 3 * pulse;
      }
      const scale = r * 0.58 * unit;
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = school.color;
      ctx.fill(path);
      if (dark) {
        // a second pass doubles up the glow so the black glyph stands out against the night sky
        ctx.fill(path);
      }
      ctx.restore();
    }
    ctx.restore();

    // a single spark orbiting the outer ring
    const orbit = this.time * 1.4 + s.sway;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, s.x + Math.cos(orbit) * r * 1.06, sy + Math.sin(orbit) * r * 1.06, 1.4, glow, fade);
  }
}
