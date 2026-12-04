// Fireflies that blink in three loosely synced groups and pink petals drifting down.

import { drawGlow, parallaxY, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const FIREFLY_COLORS = ['#e1e389', '#a9f59e', '#ffe999', '#bceca6'];
const PETAL_COLORS = ['#ff91ca', '#f7b2d9', '#ec92e1', '#ffd6eb'];
// each group of fireflies flashes on its own rhythm (seconds), so flashes ripple through in waves
const GROUP_PERIODS = [3.2, 4.1, 5.3];
const FLASH_SECONDS = 0.4;

interface Drifter {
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
}

interface Firefly extends Drifter {
  // seconds between flashes, and where in that cycle this one starts
  period: number;
  flash: number;
}

export class ForestEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private fireflies: Firefly[] = [];
  private petals: Drifter[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    const mobile = w < 768;

    this.fireflies = Array.from({ length: mobile ? 25 : 50 }, (_, i) => {
      const group = i % GROUP_PERIODS.length;
      return {
        period: GROUP_PERIODS[group] * rand(0.95, 1.05),
        flash: group * 1.1 + rand(0, 0.9),
        x: rand(0, w),
        y: rand(0, h),
        vx: rand(-8, 8),
        vy: rand(-6, 6),
        size: rand(1.3, 3.2),
        alpha: rand(0.35, 0.95),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.6, 1.9),
        color: pick(FIREFLY_COLORS),
        depth: rand(0.3, 1)
      };
    });

    this.petals = Array.from({ length: mobile ? 12 : 25 }, () => ({
      x: rand(0, w),
      y: rand(0, h),
      vx: rand(8, 22),
      vy: rand(14, 34),
      size: rand(3.6, 6.8),
      alpha: rand(0.35, 0.75),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.7, 1.7),
      color: pick(PETAL_COLORS),
      depth: rand(0.8, 1)
    }));
  }

  draw({ ctx, dt, scrollY }: EffectFrame): void {
    this.time += dt;
    const { w, h } = this;
    const t = this.time;
    ctx.save();

    // fireflies wander, blinking with a quick bright flash, then dark (a faint ember) until the next
    for (const p of this.fireflies) {
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 14) * dt;
      p.y += (p.vy + Math.cos(t * p.speed * 0.8 + p.phase) * 10) * dt;
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
      if (p.y < -12) p.y = h + 12;
      if (p.y > h + 12) p.y = -12;

      const cycle = (((t + p.flash) % p.period) + p.period) % p.period;
      const flash = cycle < FLASH_SECONDS ? Math.sin((cycle / FLASH_SECONDS) * Math.PI) : 0;
      const brightness = 0.12 + 0.88 * flash;
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, p.x, parallaxY(p.y, p.depth, h, scrollY), p.size * (1.1 + 0.4 * flash), p.color, p.alpha * brightness);
      ctx.globalCompositeOperation = 'source-over';
    }

    // pink petals tumbling down
    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 18) * dt;
      p.y += p.vy * dt;
      if (p.y > h + 12) {
        p.y = -12;
        p.x = Math.random() * w;
      }
      if (p.x > w + 12) p.x = -12;

      ctx.save();
      ctx.translate(p.x, parallaxY(p.y, p.depth, h, scrollY));
      ctx.rotate(t * p.speed + p.phase);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
}
