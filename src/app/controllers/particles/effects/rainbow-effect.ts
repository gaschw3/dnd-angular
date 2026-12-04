// Neon data streaks going up and down. Kind of Matrix-style

import { parallaxY, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

// mostly cyan, magenta and violet, with occasional green and yellow accents
const NEON = ['#00f7ff', '#00f7ff', '#ff00dd', '#ff00dd', '#bb00ff', '#bb00ff', '#7dff9e', '#ffe600'];
// share of streaks drawn in front of the page
const FRONT_SHARE = 0.15;

interface Streak {
  x: number;
  y: number;
  // negative vy goes upward
  vy: number;
  size: number;
  length: number;
  alpha: number;
  // the y where this streak fades out (some stop mid-screen)
  cutoff: number;
  color: string;
  front: boolean;
  depth: number;
}

export class RainbowEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private streaks: Streak[] = [];

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    const count = w < 768 ? 55 : 110;
    this.streaks = Array.from({ length: count }, () => {
      const down = Math.random() > 0.5;
      return {
        x: rand(0, w),
        y: rand(0, h),
        vy: (down ? 1 : -1) * rand(180, 460),
        size: rand(1.5, 2.9),
        length: rand(90, 290),
        alpha: rand(0.4, 0.9),
        cutoff: this.newCutoff(down),
        color: pick(NEON),
        front: Math.random() < FRONT_SHARE,
        depth: rand(0.4, 1)
      };
    });
  }

  draw({ ctx, front, dt, scrollY }: EffectFrame): void {
    const { w, h } = this;
    if (front) {
      front.clearRect(0, 0, w, h);
      front.save();
      front.lineCap = 'round';
      front.globalCompositeOperation = 'lighter';
    }
    ctx.save();
    ctx.lineCap = 'round';
    // neon adds up where streaks cross
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.streaks) {
      p.y += p.vy * dt;
      const down = p.vy > 0;
      const head = down ? p.y + p.length : p.y;
      const tail = down ? p.y : p.y + p.length;
      const remaining = down ? p.cutoff - head : head - p.cutoff;

      // fade out as the streak reaches its cutoff (or leaves the screen), then respawn
      if (remaining < -p.length * 0.35 || (down && p.y > h) || (!down && p.y + p.length < 0)) {
        const nextDown = Math.random() > 0.5;
        p.vy = (nextDown ? 1 : -1) * Math.abs(p.vy);
        p.x = Math.random() * w;
        p.y = nextDown ? -p.length : h;
        p.cutoff = this.newCutoff(nextDown);
        p.front = Math.random() < FRONT_SHARE;
        continue;
      }

      const fade = remaining < p.length ? Math.max(0, (remaining + p.length * 0.35) / (p.length * 1.35)) : 1;
      const target = p.front && front ? front : ctx;
      const shift = parallaxY(p.y, p.depth, h, scrollY, p.length + 20) - p.y;
      const drawTail = tail + shift;
      const drawHead = head + shift;

      // fades in from the tail to a white tip
      const grad = target.createLinearGradient(p.x, drawTail, p.x, drawHead);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.75, p.color);
      grad.addColorStop(0.95, p.color);
      grad.addColorStop(1, '#ffffff');
      target.strokeStyle = grad;
      target.beginPath();
      target.moveTo(p.x, drawTail);
      target.lineTo(p.x, drawHead);

      // keep a few foreground streaks translucent so text is easier to read
      const alpha = p.alpha * fade * (p.front ? 0.65 : 1);
      target.globalAlpha = alpha * 0.22;
      target.lineWidth = p.size * 4;
      target.stroke();
      target.globalAlpha = alpha;
      target.lineWidth = p.size;
      target.stroke();
    }
    ctx.restore();
    front?.restore();
  }

  private newCutoff(down: boolean): number {
    return down ? this.h * rand(0.35, 1.1) : this.h * rand(-0.1, 0.65);
  }
}
