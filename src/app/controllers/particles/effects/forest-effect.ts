// Fireflies that blink in three loosely synced groups and leave short trails, petals that flip as they tumble down,
// and a low mist drifting along the ground

import { TAU, drawGlow, glowSprite, parallaxY, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const FIREFLY_COLORS = ['#e1e389', '#a9f59e', '#ffe999', '#bceca6'];
const PETAL_COLORS = ['#ff91ca', '#f7b2d9', '#ec92e1', '#ffd6eb'];
const PETAL_UNDERSIDE = '#7a2d55';
const PETAL_VEIN = '#fff3f8';
const MIST_COLOR = '#cfe6c4';
// each group of fireflies flashes on its own rhythm (seconds), so flashes ripple through in waves
const GROUP_PERIODS = [3.2, 4.1, 5.3];
const FLASH_SECONDS = 0.45;
// a trail point is dropped this often (s), and a trail keeps this many
const TRAIL_STEP = 1 / 50;
const TRAIL_POINTS = 14;

interface TrailPoint {
  x: number;
  y: number;
  brightness: number;
}
interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
  depth: number;
  // seconds between flashes, and where in that cycle this one starts
  period: number;
  flash: number;
  // fixed-size ring buffer of recent screen positions
  trail: TrailPoint[];
  trailHead: number;
  trailCount: number;
  sinceTrail: number;
}
interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
  // how fast it flips over
  flip: number;
  color: string;
  depth: number;
}
interface Mist {
  x: number;
  // how far above the bottom
  rise: number;
  r: number;
  vx: number;
  alpha: number;
}

export class ForestEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private fireflies: Firefly[] = [];
  private petals: Petal[] = [];
  private mist: Mist[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    const mobile = w < 768;

    this.fireflies = Array.from({ length: mobile ? 22 : 42 }, (_, i) => {
      const group = i % GROUP_PERIODS.length;
      return {
        period: GROUP_PERIODS[group] * rand(0.95, 1.05),
        flash: group * 1.1 + rand(0, 0.9),
        x: rand(0, w),
        // most of them gather low, toward the ground
        y: h - h * Math.pow(Math.random(), 1.7) * 0.95,
        vx: rand(-10, 10),
        vy: rand(-6, 6),
        size: rand(1.3, 3),
        alpha: rand(0.45, 1),
        phase: rand(0, TAU),
        speed: rand(0.6, 1.9),
        color: pick(FIREFLY_COLORS),
        depth: rand(0.3, 1),
        trail: Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: 0, brightness: 0 })),
        trailHead: 0,
        trailCount: 0,
        sinceTrail: 0
      };
    });
    this.petals = Array.from({ length: mobile ? 10 : 20 }, () => this.newPetal(true));
    this.mist = Array.from({ length: 8 }, () => ({
      x: rand(-100, w + 100),
      rise: rand(0, 70),
      r: rand(110, 200),
      vx: rand(5, 12) * (Math.random() < 0.5 ? -1 : 1),
      alpha: rand(0.05, 0.09)
    }));
  }

  draw({ ctx, dt, scrollY }: EffectFrame): void {
    const t = (this.time += dt);
    const { w, h } = this;
    ctx.save();

    // the ground mist drifts both ways, softly breathing
    const mist = glowSprite(MIST_COLOR, true);
    for (const m of this.mist) {
      m.x += m.vx * dt;
      if (m.x < -m.r * 1.5) m.x = w + m.r;
      if (m.x > w + m.r * 1.5) m.x = -m.r;
      ctx.globalAlpha = m.alpha * (0.8 + 0.2 * Math.sin(t * 0.3 + m.r));
      ctx.drawImage(mist, m.x - m.r * 1.6, h - m.rise - m.r * 0.6, m.r * 3.2, m.r * 1.2);
    }

    // fireflies wander, with a quick bright flash that leaves a short fading trail, then dark (a faint ember)
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.fireflies) {
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 16) * dt;
      p.y += (p.vy + Math.cos(t * p.speed * 0.8 + p.phase) * 11) * dt;
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
      if (p.y < h * 0.05) p.vy = Math.abs(p.vy);
      if (p.y > h - 6) p.vy = -Math.abs(p.vy);

      const cycle = (((t + p.flash) % p.period) + p.period) % p.period;
      const flash = cycle < FLASH_SECONDS ? Math.sin((cycle / FLASH_SECONDS) * Math.PI) : 0;
      const brightness = 0.12 + 0.88 * flash;
      const y = parallaxY(p.y, p.depth, h, scrollY);

      if ((p.sinceTrail += dt) >= TRAIL_STEP) {
        p.sinceTrail = 0;
        const slot = p.trail[p.trailHead];
        slot.x = p.x;
        slot.y = y;
        // only leave glowing trails while flashing so dim resting embers don't spam faint overdraw
        slot.brightness = flash > 0 ? brightness : 0;
        p.trailHead = (p.trailHead + 1) % TRAIL_POINTS;
        if (p.trailCount < TRAIL_POINTS) {
          p.trailCount++;
        }
      }
      const count = p.trailCount;
      const start = (p.trailHead - count + TRAIL_POINTS) % TRAIL_POINTS;
      for (let i = 0; i < count; i++) {
        const q = p.trail[(start + i) % TRAIL_POINTS];
        if (q.brightness <= 0) {
          continue;
        }
        const alpha = p.alpha * q.brightness * (i / count) * 0.35;
        if (alpha > 0.02) {
          drawGlow(ctx, q.x, q.y, p.size * 0.55, p.color, alpha);
        }
      }
      drawGlow(ctx, p.x, y, p.size * (1.1 + 0.45 * flash), p.color, p.alpha * brightness);
    }

    // petals: notched teardrops that flip over as they tumble, darker on the underside
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 18) * dt;
      p.y += p.vy * dt;
      if (p.y > h + 14 || p.x > w + 20) {
        Object.assign(p, this.newPetal(false));
      }
      this.drawPetal(ctx, p, parallaxY(p.y, p.depth, h, scrollY), t);
    }

    ctx.restore();
  }

  // anywhere at the start, then from just above the top
  private newPetal(anywhere: boolean): Petal {
    return {
      x: rand(-40, this.w),
      y: anywhere ? rand(0, this.h) : -14,
      vx: rand(8, 20),
      vy: rand(14, 30),
      size: rand(4.5, 7.5),
      phase: rand(0, TAU),
      speed: rand(0.6, 1.4),
      flip: rand(1.2, 2.6),
      color: pick(PETAL_COLORS),
      depth: rand(0.8, 1)
    };
  }

  private drawPetal(ctx: CanvasRenderingContext2D, p: Petal, y: number, t: number): void {
    const flip = Math.cos(t * p.flip + p.phase);
    const s = p.size;
    ctx.save();
    ctx.translate(p.x, y);
    ctx.rotate(Math.sin(t * p.speed * 0.7 + p.phase) * 1.2 + p.phase);
    // squashed sideways as it turns edge-on
    ctx.scale(Math.max(0.08, Math.abs(flip)), 1);
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.75, -s * 0.55, s * 0.7, s * 0.7, s * 0.16, s);
    ctx.lineTo(0, s * 0.74);
    ctx.lineTo(-s * 0.16, s);
    ctx.bezierCurveTo(-s * 0.7, s * 0.7, -s * 0.75, -s * 0.55, 0, -s);
    ctx.fill();
    if (flip < 0) {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = PETAL_UNDERSIDE;
      ctx.fill();
    }
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = PETAL_VEIN;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.7);
    ctx.lineTo(0, s * 0.6);
    ctx.stroke();
    ctx.restore();
  }
}
