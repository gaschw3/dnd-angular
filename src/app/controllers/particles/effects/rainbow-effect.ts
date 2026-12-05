// Neon data streaks going up and down. Kind of Matrix-style

import { parallaxY, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

// mostly cyan, magenta and violet, with occasional green and yellow accents
const NEON = ['#00f7ff', '#00f7ff', '#ff00dd', '#ff00dd', '#bb00ff', '#bb00ff', '#7dff9e', '#ffe600'];
// share of streaks drawn in front of the page
const FRONT_SHARE = 0.15;

// pre-rendered vertical streak sprites (halo + bright core + white tip) per color and direction
const streakSprites = new Map<string, HTMLCanvasElement>();

function streakSprite(color: string, down: boolean): HTMLCanvasElement {
  const key = `${color}:${down ? 'd' : 'u'}`;
  let sprite = streakSprites.get(key);
  if (!sprite) {
    const w = 32;
    const h = 160;
    const pad = 8;
    sprite = document.createElement('canvas');
    sprite.width = w;
    sprite.height = h;
    const g = sprite.getContext('2d');
    if (g) {
      const yTail = down ? pad : h - pad;
      const yHead = down ? h - pad : pad;
      const grad = g.createLinearGradient(0, yTail, 0, yHead);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.75, color);
      grad.addColorStop(0.95, color);
      grad.addColorStop(1, '#ffffff');
      g.lineCap = 'round';
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = grad;
      g.beginPath();
      g.moveTo(w / 2, yTail);
      g.lineTo(w / 2, yHead);
      g.globalAlpha = 0.22;
      g.lineWidth = 16;
      g.stroke();
      g.globalAlpha = 1;
      g.lineWidth = 4;
      g.stroke();
    }
    streakSprites.set(key, sprite);
  }
  return sprite;
}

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

interface GlitchBar {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  shift: number;
  alpha: number;
}

interface Glitch {
  age: number;
  life: number;
  stepTimer: number;
  bandY: number;
  bandH: number;
  bars: GlitchBar[];
}

export class RainbowEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private streaks: Streak[] = [];
  private glitch: Glitch | null = null;
  private nextGlitch = 0;

  reset({ width: w, height: h }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.glitch = null;
    this.nextGlitch = rand(3, 6);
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
      front.globalCompositeOperation = 'lighter';
    }
    ctx.save();
    // neon adds up where streaks cross
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.streaks) {
      p.y += p.vy * dt;
      const down = p.vy > 0;
      const head = down ? p.y + p.length : p.y;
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
      const drawY = parallaxY(p.y, p.depth, h, scrollY, p.length + 20);
      // keep a few foreground streaks translucent so text is easier to read
      const alpha = p.alpha * fade * (p.front ? 0.65 : 1);
      const drawW = p.size * 8;
      target.globalAlpha = alpha;
      target.drawImage(streakSprite(p.color, down), p.x - drawW * 0.5, drawY, drawW, p.length);
    }

    this.drawGlitch(front ?? ctx, dt);

    ctx.restore();
    front?.restore();
  }

  // rare, brief horizontal neon signal tear across the display
  private drawGlitch(target: CanvasRenderingContext2D, dt: number): void {
    if (!this.glitch) {
      if ((this.nextGlitch -= dt) <= 0) {
        this.glitch = this.newGlitch();
      }
      return;
    }
    const gl = this.glitch;
    gl.age += dt;
    if (gl.age >= gl.life) {
      this.glitch = null;
      this.nextGlitch = rand(8, 15);
      return;
    }
    // chop the bars onto new positions every ~55ms so it stutters like signal interference
    if ((gl.stepTimer -= dt) <= 0) {
      gl.stepTimer = rand(0.04, 0.075);
      gl.bars = this.glitchBars(gl.bandY, gl.bandH);
    }

    target.fillStyle = '#00f7ff';
    target.globalAlpha = 0.045;
    target.fillRect(0, gl.bandY, this.w, gl.bandH);

    for (const b of gl.bars) {
      // chromatic split: main bar plus a fainter complementary offset slice
      target.fillStyle = b.color === '#00f7ff' ? '#ff00dd' : '#00f7ff';
      target.globalAlpha = b.alpha * 0.55;
      target.fillRect(b.x + b.shift, b.y, b.w, b.h);
      target.fillStyle = b.color;
      target.globalAlpha = b.alpha;
      target.fillRect(b.x, b.y, b.w, b.h);
    }
  }

  private newGlitch(): Glitch {
    const bandH = rand(24, 68);
    const bandY = rand(this.h * 0.12, Math.max(this.h * 0.15, this.h * 0.85 - bandH));
    return {
      age: 0,
      life: rand(0.16, 0.28),
      stepTimer: 0.055,
      bandY,
      bandH,
      bars: this.glitchBars(bandY, bandH)
    };
  }

  private glitchBars(bandY: number, bandH: number): GlitchBar[] {
    const count = 2 + Math.floor(Math.random() * 3);
    return Array.from({ length: count }, () => {
      const bw = rand(this.w * 0.18, this.w * 0.72);
      return {
        x: rand(-20, Math.max(10, this.w - bw + 20)),
        y: bandY + rand(0, bandH),
        w: bw,
        h: rand(1, 3.2),
        color: pick(['#00f7ff', '#ff00dd', '#ffe600']),
        shift: rand(5, 14) * (Math.random() < 0.5 ? -1 : 1),
        alpha: rand(0.24, 0.48)
      };
    });
  }

  private newCutoff(down: boolean): number {
    return down ? this.h * rand(0.35, 1.1) : this.h * rand(-0.1, 0.65);
  }
}
