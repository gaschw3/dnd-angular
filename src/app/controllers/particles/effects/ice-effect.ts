// Snowflakes drifting down

import { drawGlow, parallaxY, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const SNOW_GLOW = '#c8f0ff';

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  // [0..1]:[far..near]; nearer flakes move more with parallax
  depth: number;
}

export class IceEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private flakes: Flake[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    const count = w < 768 ? 65 : 130;
    this.flakes = Array.from({ length: count }, () => {
      const depth = rand(0.35, 1);
      return {
        x: rand(0, w),
        y: rand(0, h),
        vx: rand(-8, 8),
        vy: rand(26, 70) * depth,
        size: rand(1.2, 4) * depth,
        alpha: rand(0.3, 0.95),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.6, 1.7),
        depth
      };
    });
  }

  draw({ ctx, dt, scrollY }: EffectFrame): void {
    this.time += dt;
    const { w, h } = this;
    ctx.save();
    for (const p of this.flakes) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.time * p.speed + p.phase) * 18) * dt;

      if (p.y > h + 10) {
        p.y = -10;
        p.x = Math.random() * w;
      }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      drawGlow(ctx, p.x, parallaxY(p.y, p.depth, h, scrollY), p.size * 1.2, SNOW_GLOW, p.alpha);
    }
    ctx.restore();
  }
}
