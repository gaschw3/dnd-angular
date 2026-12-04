// Three translucent waves making a sea along the obttom with foamy bubbles in them
// This one could use some work. They don't really look like waves or foam, more like gently undulating blue goo

import { rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

interface Foam {
  x: number;
  vx: number;
  size: number;
  // layer 0 = front wave
  layer: number;
  alpha: number;
  phase: number;
  speed: number;
}

export class GreekEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private foam: Foam[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    const count = w < 768 ? 55 : 110;
    this.foam = Array.from({ length: count }, () => ({
      x: rand(0, w),
      vx: rand(-9, 9),
      size: rand(1.4, 5.2),
      layer: Math.floor(Math.random() * 3),
      alpha: rand(0.25, 0.8),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.7, 1.8)
    }));
  }

  draw({ ctx, dt }: EffectFrame): void {
    this.time += dt;
    const { w, h } = this;
    const t = this.time;
    ctx.save();

    const waveY = (x: number, layer: number): number => {
      const surge = Math.sin(t * (0.55 + layer * 0.12) + layer * 1.9) * (14 + layer * 4);
      const baseY = h - (22 + layer * 16) - surge;
      const ripple =
        Math.sin(x * (0.0045 + layer * 0.0012) + t * (1.1 - layer * 0.18) + layer * 2) * (6 + layer * 2) +
        Math.cos(x * 0.011 - t * 0.85 + layer) * 3;
      return baseY + ripple;
    };

    for (let layer = 2; layer >= 0; layer--) {
      const points: { x: number; y: number }[] = [];
      for (let x = 0; x <= w + 20; x += 20) {
        points.push({ x, y: waveY(x, layer) });
      }

      // translucent water body
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (const pt of points) {
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, h - 85, 0, h);
      if (layer === 2) {
        grad.addColorStop(0, 'rgba(105, 200, 235, 0.20)');
        grad.addColorStop(1, 'rgba(24, 105, 165, 0.26)');
      } else if (layer === 1) {
        grad.addColorStop(0, 'rgba(85, 185, 228, 0.26)');
        grad.addColorStop(1, 'rgba(18, 92, 152, 0.34)');
      } else {
        grad.addColorStop(0, 'rgba(65, 168, 218, 0.30)');
        grad.addColorStop(1, 'rgba(14, 72, 132, 0.42)');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // a white crest line along the top of each wave
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = `rgba(255, 252, 245, ${0.65 - layer * 0.12})`;
      ctx.lineWidth = 3.2 - layer * 0.6;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.7)';
      ctx.shadowBlur = 6;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // foam floating in the waves
    for (const p of this.foam) {
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 8) * dt;
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      const crestY = waveY(p.x, p.layer);
      const offsetBehind = 4 + ((Math.sin(t * p.speed + p.phase) + 1) * 0.5) * 20;
      const shimmer = 0.4 + 0.6 * Math.abs(Math.sin(t * p.speed + p.phase));

      ctx.globalAlpha = p.alpha * shimmer;
      ctx.fillStyle = 'rgba(255, 253, 248, 0.9)';
      ctx.beginPath();
      ctx.arc(p.x, crestY + offsetBehind, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
