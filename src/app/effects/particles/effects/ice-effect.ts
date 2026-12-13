// Aurora along the top while snow falls. Occasional gusts whip up a 'blizzard'
import { TAU, drawGlow, glowSprite, parallaxY, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const SNOW_GLOW = '#c8f0ff';
const CRYSTAL = '#e6f8ff';

// how long a gust takes to start, hold, and fade in seconds
const GUST_RISE = 15;
const GUST_HOLD = 15;
const GUST_FALL = 15;
// gust speed (px/s)
const GUST_PUSH = 430;

const CURTAIN_BANDS: readonly (readonly [number, number, 'upper' | 'lower'])[] = [
  [1, 0.12, 'upper'],
  [0.7, 0.15, 'lower'],
  [0.45, 0.22, 'lower'],
  [0.22, 0.3, 'lower']
];
// the curtains are drawn at this scale and stretched up, which blurs them
const AURORA_SCALE = 1 / 4;
const AURORA_STEP = 12;

// unit-radius six-armed snowflake path, scaled per crystal
const CRYSTAL_PATH = (() => {
  const path = new Path2D();
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const rot = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
    const [tipX, tipY] = rot(0, -1);
    const [midX, midY] = rot(0, -0.55);
    const [lX, lY] = rot(-0.28, -0.8);
    const [rX, rY] = rot(0.28, -0.8);
    path.moveTo(0, 0);
    path.lineTo(tipX, tipY);
    path.moveTo(midX, midY);
    path.lineTo(lX, lY);
    path.moveTo(midX, midY);
    path.lineTo(rX, rY);
  }
  return path;
})();

interface Curtain {
  // where the curtain's lower edge hangs, as a share of the height below the navbar
  y: number;
  amp: number;
  // how far it reaches up, as a share of the height
  len: number;
  alpha: number;
  phase: number;
  speed: number;
  lower: string;
  upper: string;
}
interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  rot: number;
  // [0..1]:[far..near]; nearer flakes fall faster, are pushed harder and move more with parallax
  depth: number;
  // near flakes are drawn as six-armed crystals in front of the page
  crystal: boolean;
}

interface Blizzard {
  x: number;
  y: number;
  vy: number;
  size: number;
  alpha: number;
  depth: number;
  // how strong a gust has to be before this one shows, so more appear as it builds
  threshold: number;
}

interface FrostCrystal {
  x: number;
  y: number;
  size: number;
  rot: number;
  phase: number;
  // how frosted the screen must be [0..0.8] before this crystal blooms
  threshold: number;
}

export class IceEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private top = 0;
  private time = 0;
  private curtains: Curtain[] = [];
  private flakes: Flake[] = [];
  private blizzard: Blizzard[] = [];
  private frostCrystals: FrostCrystal[] = [];
  // corner/edge frost creep [0..1], builds with a blizzard gust and melts back slowly after
  private frost = 0;
  private frostGrad: CanvasGradient | null = null;
  private frostGradCtx: CanvasRenderingContext2D | null = null;
  private scratch: HTMLCanvasElement | null = null;
  private xs = new Float32Array(0);
  private bases = new Float32Array(0);
  private sweeps = new Float32Array(0);
  private lens = new Float32Array(0);
  // seconds into the current gust, or -1 between gusts
  private gustTime = -1;
  private nextGust = 0;

  dispose(): void {
    this.scratch = null;
    this.frostGrad = null;
    this.frostGradCtx = null;
  }

  reset({ width: w, height: h, navBottom }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.top = navBottom;
    this.gustTime = -1;
    this.nextGust = rand(4, 7);
    this.frost = 0;
    this.frostGrad = null;
    this.frostCrystals = buildFrostCrystals(w, h, navBottom);
    this.curtains = [
      { y: 0.13, amp: 0.03, len: 0.2, alpha: 0.9, phase: 0, speed: 0.16, lower: 'rgb(60, 240, 170)', upper: 'rgb(130, 90, 255)' },
      { y: 0.21, amp: 0.025, len: 0.14, alpha: 0.65, phase: 2.3, speed: 0.12, lower: 'rgb(45, 215, 200)', upper: 'rgb(80, 140, 255)' }
    ];
    const small = w < 768;
    this.flakes = Array.from({ length: small ? 65 : 130 }, () => {
      const depth = rand(0.35, 1);
      return {
        x: rand(0, w),
        y: rand(0, h),
        vx: rand(-8, 8),
        vy: rand(24, 62) * depth,
        size: rand(1.2, 3.6) * depth,
        alpha: rand(0.35, 0.95),
        phase: rand(0, TAU),
        speed: rand(0.6, 1.7),
        rot: rand(0, TAU),
        depth,
        crystal: depth > 0.8
      };
    });
    this.blizzard = Array.from({ length: small ? 260 : 600 }, () => {
      const depth = rand(0.35, 0.85);
      return {
        x: rand(0, w),
        y: rand(0, h),
        vy: rand(30, 70) * depth,
        size: rand(1, 2.6) * depth,
        alpha: rand(0.3, 0.8),
        depth,
        threshold: rand(0, 0.85)
      };
    });
  }

  draw({ ctx, front, dt, scrollY }: EffectFrame): void {
    const t = (this.time += dt);
    const { w, h } = this;
    const g = this.gust(dt);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.drawCurtains(ctx, t);

    // the soft distant snow, and the blizzard a gust whips up, both behind the page
    for (const p of this.flakes) {
      this.move(p, dt, t, g);
      if (!p.crystal) {
        drawGlow(ctx, p.x, parallaxY(p.y, p.depth, h, scrollY), p.size * 1.2, SNOW_GLOW, p.alpha * (1 - g * 0.3));
      }
    }
    if (g > 0) {
      for (const p of this.blizzard) {
        p.y += p.vy * (1 + g) * dt;
        p.x += (GUST_PUSH * 1.3 * g * p.depth + 6) * dt;
        if (p.y > h + 10) {
          p.y = -10;
          p.x = rand(0, w);
        }
        if (p.x > w + 12) {
          p.x = -12;
          p.y = rand(0, h);
        }
        // each one shows once the gust is past its threshold, fading in as it builds and out as it dies
        const show = Math.min(1, (g - p.threshold) / 0.15);
        if (show > 0) {
          drawGlow(ctx, p.x, parallaxY(p.y, p.depth, h, scrollY), p.size * 1.2, SNOW_GLOW, p.alpha * show);
        }
      }
    }
    ctx.restore();

    // the near crystals, in front of the page (behind it too if there's no front canvas)
    const target = front ?? ctx;
    if (front) {
      front.clearRect(0, 0, w, h);
    }
    target.save();
    target.globalCompositeOperation = 'lighter';
    for (const p of this.flakes) {
      if (p.crystal) {
        this.drawCrystal(target, p, parallaxY(p.y, p.depth, h, scrollY));
      }
    }
    this.drawCornerFrost(target, g, dt);
    target.restore();
  }

  // icy windowpane frost vignette and glistening edge micro-crystals during a blizzard
  private drawCornerFrost(ctx: CanvasRenderingContext2D, g: number, dt: number): void {
    if (g > this.frost) {
      this.frost = Math.min(1, this.frost + (g - this.frost) * Math.min(1, dt * 0.75));
    } else if (this.frost > 0) {
      this.frost = Math.max(0, this.frost - dt * 0.13);
    }
    const level = this.frost;
    if (level <= 0.01) {
      return;
    }

    const { w, h, top, time: t } = this;
    // rich screen-wide frosted-glass vignette creeping inward from all edges
    if (!this.frostGrad || this.frostGradCtx !== ctx) {
      const cy = top + (h - top) * 0.5;
      const grad = ctx.createRadialGradient(w * 0.5, cy, Math.min(w, h - top) * 0.28, w * 0.5, cy, Math.hypot(w, h - top) * 0.55);
      grad.addColorStop(0, 'rgba(175, 226, 255, 0)');
      grad.addColorStop(0.62, 'rgba(175, 226, 255, 0.22)');
      grad.addColorStop(0.86, 'rgba(205, 238, 255, 0.58)');
      grad.addColorStop(1, 'rgba(232, 248, 255, 1)');
      this.frostGrad = grad;
      this.frostGradCtx = ctx;
    }
    ctx.globalAlpha = 0.44 * level;
    ctx.fillStyle = this.frostGrad;
    ctx.fillRect(0, top, w, h - top);

    // deeper frosted pools tucked into the four corners
    const haze = glowSprite(SNOW_GLOW, true);
    const hr = Math.min(w, h) * 0.34 * (0.55 + 0.45 * level);
    ctx.globalAlpha = 0.34 * level;
    for (const [cx, cy] of [[0, top], [w, top], [0, h], [w, h]]) {
      ctx.drawImage(haze, cx - hr, cy - hr, hr * 2, hr * 2);
    }

    // glistening micro-crystals crusting the frosted edges and corners
    ctx.strokeStyle = CRYSTAL;
    ctx.lineCap = 'round';
    for (const c of this.frostCrystals) {
      const show = Math.min(1, (level - c.threshold) / 0.25);
      if (show <= 0) {
        continue;
      }
      const glint = 0.65 + 0.35 * Math.sin(t * 2.2 + c.phase);
      const s = c.size * (0.55 + 0.45 * show);
      drawGlow(ctx, c.x, c.y, s * 0.65, SNOW_GLOW, show * 0.24 * glint);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(s, s);
      ctx.globalAlpha = show * 0.5 * glint;
      ctx.lineWidth = 0.75 / s;
      ctx.stroke(CRYSTAL_PATH);
      ctx.restore();
    }
  }

  // the gust's strength [0..1] this frame, starting a new one when it's due
  private gust(dt: number): number {
    if (this.gustTime < 0) {
      if ((this.nextGust -= dt) <= 0) {
        this.gustTime = 0;
      }
      return 0;
    }
    const gt = (this.gustTime += dt);
    const holdEnd = GUST_RISE + GUST_HOLD;
    if (gt > holdEnd + GUST_FALL) {
      this.gustTime = -1;
      this.nextGust = rand(15, 25);
      return 0;
    }
    if (gt < GUST_RISE) {
      return Math.sin(((gt / GUST_RISE) * Math.PI) / 2) ** 2;
    }
    return gt < holdEnd ? 1 : Math.max(0, 1 - (gt - holdEnd) / GUST_FALL);
  }

  private move(p: Flake, dt: number, t: number, g: number): void {
    p.y += p.vy * (1 + g * 0.4) * dt;
    p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 16 + g * GUST_PUSH * p.depth) * dt;
    p.rot += (0.4 + g * 3) * dt * (p.phase > Math.PI ? 1 : -1);
    if (p.y > this.h + 10) {
      p.y = -10;
      p.x = Math.random() * this.w;
    }
    if (p.x < -12) p.x = this.w + 12;
    if (p.x > this.w + 12) p.x = -12;
  }

  // each curtain is drawn into a small scratch canvas as a few nested wavy bands, then dimmed and brightened along
  // its length by one horizontal gradient (the folds, and the bright bands sweeping along it), then stretched back
  // up over the sky, which blurs it into a soft glow
  private drawCurtains(ctx: CanvasRenderingContext2D, t: number): void {
    const { w, h } = this;
    // curtains only live in the upper band of the sky, so only allocate/blur that slice
    const bandH = Math.min(h, Math.ceil(this.top + h * 0.38));
    const scratch = (this.scratch ??= document.createElement('canvas'));
    const sw = Math.ceil(w * AURORA_SCALE);
    const sh = Math.ceil(bandH * AURORA_SCALE);
    if (scratch.width !== sw || scratch.height !== sh) {
      scratch.width = sw;
      scratch.height = sh;
    }
    const g = scratch.getContext('2d');
    if (!g) {
      return;
    }
    const n = Math.ceil(w / AURORA_STEP) + 2;
    if (this.xs.length !== n) {
      this.xs = new Float32Array(n);
      this.bases = new Float32Array(n);
      this.sweeps = new Float32Array(n);
      this.lens = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        this.xs[i] = (i - 1) * AURORA_STEP;
      }
    }
    const { xs, bases, sweeps, lens } = this;
    for (const c of this.curtains) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, sw, sh);
      g.setTransform(AURORA_SCALE, 0, 0, AURORA_SCALE, 0, 0);
      for (let i = 0; i < n; i++) {
        const x = xs[i];
        bases[i] = (c.y + Math.sin(x * 0.0042 + t * c.speed + c.phase) * c.amp + Math.sin(x * 0.011 - t * c.speed * 1.7) * c.amp * 0.4) * h + this.top;
        const s = 0.5 + 0.5 * Math.sin(x * 0.0045 - t * 0.22 + c.phase * 2);
        sweeps[i] = s;
        lens[i] = c.len * h * (0.55 + 0.7 * s);
      }

      // the bands, each from just below the lower edge up to its share of the curtain's length
      g.globalCompositeOperation = 'lighter';
      g.filter = 'blur(2px)';
      for (const [reach, alpha, color] of CURTAIN_BANDS) {
        g.globalAlpha = alpha;
        g.fillStyle = c[color];
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const x = xs[i];
          const y = bases[i] - lens[i] * reach;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        for (let i = n - 1; i >= 0; i--) {
          g.lineTo(xs[i], bases[i] + lens[i] * 0.06);
        }
        g.fill();
      }
      g.filter = 'none';
      g.globalAlpha = 1;

      // brightness along the curtain: folds, sweeping bands, fine shimmering rays, and a fade at each end of the screen
      const shade = g.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i < n; i++) {
        const x = xs[i];
        if (x < 0 || x > w) {
          continue;
        }
        const fold = 0.5 + 0.5 * Math.sin(x * 0.021 + t * 0.55 + c.phase);
        // broad and gentle: the gradient only has a stop every AURORA_STEP px, so anything finer turns into hard lines
        const ray = 0.85 + 0.15 * Math.sin(x * 0.045 + c.phase * 3 + Math.sin(t * 0.3 + x * 0.008) * 1.5);
        const edge = Math.max(0, Math.min(1, x / 80, (w - x) / 80));
        shade.addColorStop(x / w, `rgba(0, 0, 0, ${c.alpha * (0.12 + 0.88 * fold * sweeps[i]) * ray * edge})`);
      }
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = shade;
      g.fillRect(0, 0, w, bandH);

      ctx.drawImage(scratch, 0, 0, w, bandH);
    }
  }
  // a six-armed crystal with a faint glow behind it
  private drawCrystal(ctx: CanvasRenderingContext2D, p: Flake, y: number): void {
    const s = p.size * 2.3;
    drawGlow(ctx, p.x, y, s * 0.6, SNOW_GLOW, p.alpha * 0.35);
    ctx.save();
    ctx.translate(p.x, y);
    ctx.rotate(p.rot);
    ctx.scale(s, s);
    ctx.globalAlpha = p.alpha;
    ctx.strokeStyle = CRYSTAL;
    ctx.lineWidth = 0.9 / s;
    ctx.lineCap = 'round';
    ctx.stroke(CRYSTAL_PATH);
    ctx.restore();
  }
}

// scattered rime micro-crystals hugging the viewport edges, densest in the corners
function buildFrostCrystals(w: number, h: number, top: number): FrostCrystal[] {
  const crystals: FrostCrystal[] = [];
  const band = Math.min(95, Math.max(46, Math.min(w, h) * 0.095));
  const corners: [number, number, number, number][] = [
    [0, top, 1, 1],
    [w, top, -1, 1],
    [0, h, 1, -1],
    [w, h, -1, -1]
  ];
  // corner clusters (appear first as the blizzard begins)
  const perCorner = w < 768 ? 5 : 8;
  for (const [cx, cy, sx, sy] of corners) {
    for (let i = 0; i < perCorner; i++) {
      const dist = Math.pow(Math.random(), 1.4);
      const a = rand(0.08, Math.PI * 0.42);
      crystals.push({
        x: cx + sx * Math.cos(a) * dist * band * 1.45,
        y: cy + sy * Math.sin(a) * dist * band * 1.45,
        size: rand(4, 10) * (1.1 - dist * 0.45),
        rot: rand(0, TAU),
        phase: rand(0, TAU),
        threshold: dist * 0.55
      });
    }
  }
  // sparse crystals along the straight edges (appear once the blizzard peaks)
  const edgeCount = w < 768 ? 10 : 20;
  for (let i = 0; i < edgeCount; i++) {
    const side = i % 4;
    const inset = Math.pow(Math.random(), 1.8) * band * 0.7;
    const x = side === 0 ? inset : side === 1 ? w - inset : rand(band, Math.max(band + 1, w - band));
    const y = side === 2 ? top + inset : side === 3 ? h - inset : rand(top + band, Math.max(top + band + 1, h - band));
    crystals.push({
      x,
      y,
      size: rand(3.5, 7.5),
      rot: rand(0, TAU),
      phase: rand(0, TAU),
      threshold: rand(0.3, 0.72)
    });
  }
  return crystals;
}
