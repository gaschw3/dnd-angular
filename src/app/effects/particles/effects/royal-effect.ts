// Torches burn, ash drifts down, and one cold shaft of daylight cuts through

import { TAU, drawGlow, glowSprite, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const SPARK_COLORS = ['#ff9436', '#ffb84d', '#e85d24'];
const SPARK_DYING = '#c93b1a';
const ASH_COLORS = ['#8d8580', '#6f6763', '#a39b94'];
const ASH_WARM = '#b0785a';
const SMOKE = '70, 62, 60';

// how far below its banner a torch hangs (px), closer on short screens; matches $torch-y in _royal.scss
const torchDrop = (h: number): number => Math.min(150, h * 0.18);
// the light beam: where it enters, its tilt, and its width, as parts of 1
const SHAFT_X = 0.3;
const SHAFT_ANGLE = 0.5;
const SHAFT_HALF = 0.07;
const ASH_WARM_DIST_SQ = 100 * 100;

interface Torch {
  x: number;
  y: number;
  // 1 on the left wall, -1 on the right
  side: number;
  phase: number;
  // flicker [0..1]
  flame: number;
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  phase: number;
  color: string;
}
interface Ash {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  spinSpeed: number;
  phase: number;
  color: string;
}
interface Dust {
  x: number;
  y: number;
  phase: number;
  size: number;
}
interface Smoke {
  x: number;
  y: number;
  r: number;
  vx: number;
  alpha: number;
  phase: number;
}

export class RoyalEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private top = 0;
  private time = 0;
  // how bright the shaft is this frame [0..1]
  private daylight = 1;
  private shaft: HTMLCanvasElement | null = null;
  private smokeTex: HTMLCanvasElement | null = null;
  private mainObserver: MutationObserver | null = null;
  private torches: Torch[] = [];
  private sparks: Spark[] = [];
  private ash: Ash[] = [];
  private dust: Dust[] = [];
  private smoke: Smoke[] = [];

  dispose(): void {
    this.mainObserver?.disconnect();
    this.mainObserver = null;
  }

  reset({ width: w, height: h, navBottom }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.top = navBottom;
    this.shaft ??= shaftSprite();
    this.smokeTex ??= smokeSprite();
    this.torches = [];
    this.placeTorches();
    this.watchLayout();
    this.sparks = [];
    const small = w < 768;
    this.ash = Array.from({ length: small ? 26 : 48 }, () => this.newAsh(true));
    this.dust = Array.from({ length: small ? 40 : 80 }, () => ({ x: rand(0, w), y: rand(0, h), phase: rand(0, TAU), size: rand(0.5, 1.2) }));
    this.smoke = Array.from({ length: small ? 5 : 9 }, () => ({
      x: rand(-0.1, 1.1) * w,
      y: rand(0, 0.22) * h,
      r: rand(90, 170),
      vx: rand(3, 9) * (Math.random() < 0.5 ? -1 : 1),
      alpha: rand(0.05, 0.1),
      phase: rand(0, TAU)
    }));
  }

  draw({ ctx, dt }: EffectFrame): void {
    const t = (this.time += dt);
    const { h } = this;
    ctx.save();
    this.drawSmoke(ctx, t, dt);
    ctx.globalCompositeOperation = 'lighter';
    this.drawDaylight(ctx, t, dt);

    // torches gutter: a few uneven flickers on top of each other, with the odd dip as the flame bends
    for (const o of this.torches) {
      const n = Math.sin(t * 7.3 + o.phase) * 0.5 + Math.sin(t * 13.1 + o.phase * 2) * 0.3 + Math.sin(t * 2.1 + o.phase) * 0.6;
      o.flame += (0.78 + 0.1 * n - o.flame) * Math.min(1, dt * 12);
      drawSoftGlow(ctx, o.x, o.y - 8, h * 0.42, '#ff7a2a', 0.22 * o.flame);
      drawSoftGlow(ctx, o.x, o.y - 8, h * 0.16, '#ffb35c', 0.3 * o.flame);
      this.drawTorch(ctx, o, t);
      if (Math.random() < dt * 9) {
        this.sparks.push(this.newSpark(o));
      }
    }

    // sparks climb from the torches and sway, cooling from yellow to dull red as they die
    this.sparks = this.sparks.filter(p => (p.life += dt) < p.maxLife);
    for (const p of this.sparks) {
      p.vy *= 1 - dt * 0.3;
      p.vx *= 1 - dt * 0.8;
      p.x += (p.vx + Math.sin(t * 3 + p.phase) * 10) * dt;
      p.y += p.vy * dt;
      const age = p.life / p.maxLife;
      const twinkle = 0.5 + 0.5 * Math.sin(t * 20 + p.phase);
      drawGlow(ctx, p.x, p.y, p.size, age < 0.5 ? p.color : SPARK_DYING, (1 - age) * (0.1 + 0.9 * twinkle));
    }

    // ash tumbles down through the whole hall, and warms as it passes close to a torch
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.45;
    for (const p of this.ash) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * 0.6 + p.phase) * 6) * dt;
      p.spin += p.spinSpeed * dt;
      if (p.y > h + 8) {
        Object.assign(p, this.newAsh(false));
      }
      const face = 0.3 + 0.7 * Math.abs(Math.cos(p.spin));
      const near = this.torches.some(o => {
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        return dx * dx + dy * dy < ASH_WARM_DIST_SQ;
      });
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillStyle = near ? ASH_WARM : p.color;
      ctx.fillRect(-p.size * face, -p.size * 0.5, p.size * 2 * face, p.size);
      ctx.restore();
    }
    ctx.restore();
  }

  // watch main#main-content for the pinned pages panel toggling (.bookmarks-open hides the banners)
  private watchLayout(): void {
    this.mainObserver?.disconnect();
    const main = document.getElementById('main-content');
    if (!main || typeof MutationObserver === 'undefined') {
      return;
    }
    this.mainObserver = new MutationObserver(() => this.placeTorches());
    this.mainObserver.observe(main, { attributes: true, attributeFilter: ['class'] });
  }

  // a torch hangs below each banner that's showing (narrow screens only have the left one), keeping its flicker
  private placeTorches(): void {
    const container = document.querySelector('.theme-royal .theme-container');
    const flames = new Map(this.torches.map(o => [o.side, o.flame]));
    this.torches = [this.torch(container, 1, 0), this.torch(container, -1, 3.7)]
      .filter((o): o is Torch => o !== null)
      .map(o => ({ ...o, flame: flames.get(o.side) ?? 1 }));
  }

  private torch(container: Element | null, side: number, phase: number): Torch | null {
    const banner = container ? getComputedStyle(container, side === 1 ? '::before' : '::after') : null;
    if (!banner || banner.display === 'none') {
      return null;
    }
    const width = parseFloat(banner.width) || 0;
    const edge = parseFloat(side === 1 ? banner.left : banner.right) || 0;
    return {
      x: side === 1 ? edge + width / 2 : this.w - edge - width / 2,
      y: (parseFloat(banner.height) || 0) + torchDrop(this.h),
      side,
      phase,
      flame: 1
    };
  }

  private newSpark(o: Torch): Spark {
    return {
      x: o.x + rand(-2, 2),
      y: o.y - 12 + rand(-4, 4),
      vx: o.side * rand(2, 12),
      vy: rand(-55, -25),
      life: 0,
      maxLife: rand(1.4, 3.2),
      size: rand(0.8, 1.8),
      phase: rand(0, TAU),
      color: pick(SPARK_COLORS)
    };
  }

  // anywhere at the start, then from just above the top
  private newAsh(anywhere: boolean): Ash {
    return {
      x: rand(0, this.w),
      y: anywhere ? rand(0, this.h) : -8,
      vx: rand(-3, 3),
      vy: rand(6, 14),
      size: rand(1, 2.4),
      spin: rand(0, TAU),
      spinSpeed: rand(0.6, 1.8),
      phase: rand(0, TAU),
      color: pick(ASH_COLORS)
    };
  }

  // smoke darkens rather than glows, drifting slowly along under the rafters
  private drawSmoke(ctx: CanvasRenderingContext2D, t: number, dt: number): void {
    const { w, top, smokeTex } = this;
    if (!smokeTex) {
      return;
    }
    for (const p of this.smoke) {
      p.x += p.vx * dt;
      if (p.x < -p.r * 2) {
        p.x = w + p.r * 2;
      } else if (p.x > w + p.r * 2) {
        p.x = -p.r * 2;
      }
      const y = top + p.y;
      ctx.globalAlpha = p.alpha * (0.75 + 0.25 * Math.sin(t * 0.2 + p.phase));
      ctx.drawImage(smokeTex, p.x - p.r, y - p.r, p.r * 2, p.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  private drawDaylight(ctx: CanvasRenderingContext2D, t: number, dt: number): void {
    const { w, h, top } = this;
    this.daylight = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.13)) * (0.8 + 0.2 * Math.sin(t * 0.41));
    if (this.shaft) {
      const half = SHAFT_HALF * w;
      ctx.save();
      ctx.translate(SHAFT_X * w, top);
      ctx.rotate(-SHAFT_ANGLE);
      ctx.globalAlpha = 0.1 * this.daylight;
      ctx.drawImage(this.shaft, -half, -10, half * 2, h * 1.25);
      ctx.restore();
    }
    ctx.fillStyle = '#dfe2e8';
    for (const p of this.dust) {
      p.x += Math.sin(t * 0.3 + p.phase) * 3 * dt;
      p.y += (Math.cos(t * 0.23 + p.phase) * 2.5 - 1) * dt;
      if (p.y < -4) {
        p.y = h + 4;
      }
      const light = this.light(p.x, p.y - top);
      if (light > 0.05) {
        ctx.globalAlpha = light * 0.55;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
    }
  }

  // how brightly the shaft lights a point (y measured from below the navbar)
  private light(x: number, y: number): number {
    const c = Math.cos(SHAFT_ANGLE);
    const s = Math.sin(SHAFT_ANGLE);
    const dx = x - SHAFT_X * this.w;
    const along = dx * s + y * c;
    if (along < 0) {
      return 0;
    }
    const across = (dx * c - y * s) / (SHAFT_HALF * this.w);
    return Math.max(0, 1 - across ** 2) * Math.max(0, 1 - along / (this.h * 1.2)) * this.daylight;
  }

  // an iron sconce on edge with a flame
  private drawTorch(ctx: CanvasRenderingContext2D, o: Torch, t: number): void {
    const { x, y } = o;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#16121a';
    ctx.fillRect(x - 3, y + 13, 6, 5);
    ctx.fillRect(x - 1, y + 6, 2, 8);
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x + 3.5, y + 7);
    ctx.lineTo(x - 3.5, y + 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5a4a3c';
    ctx.fillRect(x - 6, y, 12, 1.2);

    ctx.globalCompositeOperation = 'lighter';
    const len = 12 + 6 * o.flame + Math.sin(t * 11 + o.phase) * 1.6;
    const lean = Math.sin(t * 3.1 + o.phase) * 2 + Math.sin(t * 8.3 + o.phase) * 0.8;
    const fire = ctx.createLinearGradient(0, y, 0, y - len);
    fire.addColorStop(0, 'rgba(255, 225, 150, 0.95)');
    fire.addColorStop(0.45, 'rgba(255, 140, 50, 0.85)');
    fire.addColorStop(1, 'rgba(200, 60, 20, 0)');
    ctx.fillStyle = fire;
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y);
    ctx.quadraticCurveTo(x - 5, y - len * 0.5, x + lean, y - len);
    ctx.quadraticCurveTo(x + 5, y - len * 0.5, x + 4.5, y);
    ctx.closePath();
    ctx.fill();
    drawGlow(ctx, x, y - 4, 2.6, '#ffb35c', 0.7 * o.flame);
    ctx.restore();
  }
}

// a broad soft glow of radius r, for torchlight thrown across the walls
function drawSoftGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(glowSprite(color, true), x - r, y - r, r * 2, r * 2);
}

function smokeSprite(): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${SMOKE}, 1)`);
    grad.addColorStop(1, `rgba(${SMOKE}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return canvas;
}

function shaftSprite(): HTMLCanvasElement {
  const w = 48;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) {
    return canvas;
  }
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const fade = Math.min(1, v * 5) * Math.pow(1 - v, 1.6);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      img.data[i] = 190 + 20 * v;
      img.data[i + 1] = 196 + 10 * v;
      img.data[i + 2] = 205;
      img.data[i + 3] = 255 * Math.pow(Math.sin((x / (w - 1)) * Math.PI), 2) * fade;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
