// A flickering hearth along the bottom, with embers and ash rising

import { drawGlow, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const EMBER_COLORS = ['#ff9436', '#e85d24', '#ffb84d', '#c93b1a'];
const ASH_COLOR = '#a89f96';

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
  // embers glow; ash doesn't
  ember: boolean;
}

export class RoyalEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private motes: Mote[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.motes = Array.from({ length: w < 768 ? 35 : 70 }, () => {
      const ember = Math.random() >= 0.35;
      return {
        x: rand(0, w),
        y: h - rand(0, h * 0.65),
        vx: rand(-7, 7),
        vy: ember ? -rand(20, 54) : -rand(10, 28),
        size: ember ? rand(1.2, 3.2) : rand(1, 2.6),
        alpha: ember ? rand(0.35, 0.85) : rand(0.18, 0.43),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.7, 2),
        color: ember ? pick(EMBER_COLORS) : ASH_COLOR,
        ember
      };
    });
  }

  draw({ ctx, dt }: EffectFrame): void {
    this.time += dt;
    const { w, h } = this;
    const t = this.time;
    ctx.save();

    // torchlight glow along the bottom edge
    const hearth = ctx.createLinearGradient(0, h - 120, 0, h);
    const flicker = 0.09 + Math.sin(t * 2.3) * 0.02 + Math.cos(t * 3.7) * 0.015;
    hearth.addColorStop(0, 'rgba(214, 110, 30, 0)');
    hearth.addColorStop(1, `rgba(214, 110, 30, ${flicker})`);
    ctx.fillStyle = hearth;
    ctx.fillRect(0, h - 120, w, 120);

    // rising embers and ash, fading out as they climb
    for (const p of this.motes) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 14) * dt;

      const distFromBottom = h - p.y;
      const maxHeight = h * 0.7;
      const fade = Math.max(0, 1 - distFromBottom / maxHeight);
      if (distFromBottom > maxHeight) {
        p.y = h + Math.random() * 12;
        p.x = Math.random() * w;
      }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;

      if (p.ember) {
        // glowing embers add up where they overlap
        const emberFlicker = 0.55 + 0.45 * Math.sin(t * p.speed * 3 + p.phase);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, p.x, p.y, p.size, p.color, p.alpha * fade * emberFlicker);
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = p.alpha * fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
