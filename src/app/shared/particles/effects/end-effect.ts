// Iridescent oil pool with shimmer-y gas vapor rising with oil drips from nav

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';
import { TAU, drawGlow, glowSprite, pick, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

// modifiers for gas vapor mirage effect, probably don't change them
const SHIMMER_STRIP = 4;
const SHIMMER_PAD = 8;
export const MIRAGE_TILE = 256;
// throttle SVG backdrop-filter DOM updates so Chromium doesn't re-rasterize at 120-144Hz
const MIRAGE_STEP = 1 / 24;
const WAVE_STEP = 24;

export interface MirageNodes {
  tile: SVGElement;
  fade: SVGElement;
  offsetA: SVGElement;
  offsetB: SVGElement;
}
// oil-sheen colors, used for vapor, drip glints and splash rings
//oil-sheen[0]&[1] are used for occasional embers
const OIL_SHEEN = ['#de3c50', '#23b95f', '#28a0d2', '#9137d7'];
const RIPPLE_LIFE = 1;
// how big the oil drops are drawn (their drip distance before falling stays the same)
const DROP_SCALE = 1.5;
const DROP_OIL = '#2c2336';
const FILM_DEPTH = 3;

// per wave of the pool (0 = front): sheen drift speed in px/s, strength, which third of the texture
const SHEEN_WAVES = [
  { speed: 3.5, alpha: 0.2, slice: 2 },
  { speed: -2.5, alpha: 0.3, slice: 1 },
  { speed: 8, alpha: 0.35, slice: 0 }
];

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
}

interface Vapor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
}

interface Drip {
  x: number;
  len: number;
  max: number;
  y: number;
  v: number;
  falling: boolean;
  grow: number;
  glint: string;
  // the bulb's radius when it let go, so the falling drop stays the same size
  r: number;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
  color: string;
}

export class EndEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private dpr = 1;
  private time = 0;
  private embers: Ember[] = [];
  private vapor: Vapor[] = [];
  private drips: Drip[] = [];
  private ripples: Ripple[] = [];
  private dripTop = 0;
  private oilLayer: HTMLCanvasElement | null = null;
  private slickTexture: HTMLCanvasElement | null = null;
  private oilGrads: CanvasGradient[] | null = null;
  private oilGradCtx: CanvasRenderingContext2D | null = null;
  private filmGrad: CanvasGradient | null = null;
  private filmGradCtx: CanvasRenderingContext2D | null = null;
  private waveYs: Float32Array[] = [new Float32Array(0), new Float32Array(0), new Float32Array(0)];
  private mirageTileUrl: string | null = null;
  private mirageFadeUrl: string | null = null;
  private sinceMirage = MIRAGE_STEP;

  // the svg filter nodes that drive the page-mirage refraction (live in the particles template)
  constructor(private readonly mirageNodes: () => MirageNodes | null) {}

  dispose(): void {
    this.oilLayer = null;
    this.oilGrads = null;
    this.oilGradCtx = null;
    this.filmGrad = null;
    this.filmGradCtx = null;
  }

  reset({ width: w, height: h, dpr, navBottom }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.oilGrads = null;
    this.filmGrad = null;
    const mobile = w < 768;

    // vapor wisps rising off the oil like a gasoline mirage
    this.vapor = Array.from({ length: mobile ? 10 : 20 }, () => ({
      x: rand(0, w),
      y: h - 40 - rand(0, h * 0.28),
      vx: rand(-3, 3),
      vy: -rand(10, 24),
      alpha: rand(0.05, 0.1),
      phase: rand(0, TAU),
      speed: rand(0.4, 1),
      color: pick(OIL_SHEEN)
    }));

    // oil gathers along the bottom of the navbar and drips into the pool
    this.dripTop = Math.max(0, navBottom);
    const dripCount = Math.max(2, Math.min(5, Math.round(w / 350)));
    this.drips = Array.from({ length: dripCount }, () => this.newDrip(true));
    this.ripples = [];

    // a few red and green embers
    this.embers = Array.from({ length: mobile ? 6 : 12 }, () => ({
      x: rand(0, w),
      y: h - rand(0, h * 0.35),
      vx: rand(-9, 9),
      vy: -rand(14, 46),
      size: rand(1.5, 4.3),
      alpha: rand(0.25, 0.85),
      phase: rand(0, TAU),
      speed: rand(0.9, 2.3),
      color: Math.random() < 0.28 ? OIL_SHEEN[0] : OIL_SHEEN[1]
    }));
  }

  draw({ ctx, dt }: EffectFrame): void {
    this.time += dt;
    const { w, h } = this;
    const t = this.time;
    ctx.save();
    this.animateMirage(dt);

    // the pool and its vapor are drawn to a side layer (sized to the shimmer band), then copied back in wavering strips
    const shimmerTop = Math.floor(Math.max(0, h - h * 0.3 - 110));
    const regionH = h - shimmerTop;
    const shimmerLayer = prefersReducedMotion() ? null : this.oilLayerContext(shimmerTop, regionH);
    if (shimmerLayer) {
      shimmerLayer.clearRect(-SHIMMER_PAD, shimmerTop, w + SHIMMER_PAD * 2, regionH);
    }
    const pool = shimmerLayer ?? ctx;
    const left = shimmerLayer ? -SHIMMER_PAD : 0;
    const right = shimmerLayer ? w + SHIMMER_PAD : w;

    const slickY = (x: number, layer: number): number => {
      const baseY = h - 34 - layer * 18;
      return (
        baseY +
        Math.sin(x * (0.0028 + layer * 0.001) + t * (0.35 + layer * 0.1) + layer * 1.7) * (9 + layer * 3) +
        Math.cos(x * 0.0065 - t * 0.28 + layer) * 5
      );
    };

    // sample each wave once per frame and reuse for fill, clip, and highlight stroke
    const sampleCount = Math.floor((right + WAVE_STEP - left) / WAVE_STEP) + 1;
    const grads = this.getOilGrads(pool);
    for (let layer = 2; layer >= 0; layer--) {
      let ys = this.waveYs[layer];
      if (ys.length < sampleCount) {
        ys = new Float32Array(sampleCount);
        this.waveYs[layer] = ys;
      }
      pool.beginPath();
      pool.moveTo(left, h);
      for (let i = 0, x = left; i < sampleCount; i++, x += WAVE_STEP) {
        const y = slickY(x, layer);
        ys[i] = y;
        pool.lineTo(x, y);
      }
      pool.lineTo(right, h);
      pool.closePath();

      pool.fillStyle = grads[layer];
      pool.fill();

      // fill() keeps the current path intact, so clip directly without recomputing the wave
      pool.save();
      pool.clip();
      this.drawSheen(pool, layer);
      pool.restore();
    }

    // a faint highlight on oil edges
    pool.lineWidth = 1;
    for (let layer = 2; layer >= 0; layer--) {
      const ys = this.waveYs[layer];
      pool.beginPath();
      for (let i = 0, x = left; i < sampleCount; i++, x += WAVE_STEP) {
        if (i === 0) pool.moveTo(x, ys[i]);
        else pool.lineTo(x, ys[i]);
      }
      pool.strokeStyle = `rgba(225, 215, 240, ${0.03 + layer * 0.03})`;
      pool.stroke();
    }

    this.drawVapor(pool, dt);
    if (shimmerLayer) {
      this.blitShimmer(ctx, shimmerTop);
    }
    this.drawDrips(ctx, dt, x => slickY(x, 0) + 4);

    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.embers) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 14) * dt;

      const distFromBottom = h - p.y;
      const maxHeight = h * 0.42;
      const fade = Math.max(0, 1 - distFromBottom / maxHeight);
      if (distFromBottom > maxHeight) {
        p.y = h + Math.random() * 15;
        p.x = Math.random() * w;
      }
      drawGlow(ctx, p.x, p.y, p.size, p.color, p.alpha * fade);
    }

    ctx.restore();
  }

  // Oil iridescence. A slice of one tileable texture is applied to each wave and set to
  // drift such that the waves don't all shimmer in step.
  private drawSheen(ctx: CanvasRenderingContext2D, layer: number): void {
    const wave = SHEEN_WAVES[layer];
    const tex = (this.slickTexture ??= this.buildSlickTexture());
    const sliceH = tex.height / SHEEN_WAVES.length;
    const height = 50 + layer * 16;
    const top = this.h - height;
    const tileW = tex.width * 2.2;
    const shift = (((this.time * wave.speed + layer * 0.37 * tileW) % tileW) + tileW) % tileW;

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = wave.alpha;
    for (let x = -shift - SHIMMER_PAD; x < this.w + SHIMMER_PAD; x += tileW) {
      ctx.drawImage(tex, 0, wave.slice * sliceH, tex.width, sliceH, x, top, tileW, height);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private buildSlickTexture(): HTMLCanvasElement {
    const W = 512;
    const H = 96;
    const film: [number, number, number, number][] = [
      [0, 0, 0, 0],
      [100, 60, 20, 0.3],
      [160, 20, 40, 0.7],
      [40, 50, 170, 0.65],
      [20, 140, 130, 0.55],
      [150, 165, 40, 0.4],
      [160, 20, 40, 0.2],
      [0, 0, 0, 0]
    ];
    const sample = (pos: number): [number, number, number, number] => {
      const f = pos * (film.length - 1);
      const i = Math.min(film.length - 2, Math.floor(f));
      const k = f - i;
      const a = film[i];
      const b = film[i + 1];
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
    };
    const smooth = (e0: number, e1: number, v: number): number => {
      const x = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return x * x * (3 - 2 * x);
    };

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    if (!g) {
      return canvas;
    }
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const Y = y / H;
      for (let x = 0; x < W; x++) {
        // whole-number multiples of X keep every term periodic across the tile width
        const X = (x / W) * TAU;
        const warp = Math.sin(2 * X + Y * 4.1) * 1.1 + Math.sin(3 * X - Y * 5.3 + 1.3) * 0.6;
        const v = Math.sin(3 * X + warp * 1.3 + Y * 6) * 0.5 + Math.sin(X - warp + Y * 3 + 2.1) * 0.5;
        const band = (((v + 1) * 0.7) % 1 + 1) % 1;
        const patch = smooth(0.38, 0.88, 0.5 + 0.5 * Math.sin(2 * X + Math.sin(X + Y * 3) * 1.4 + 0.7));
        const [r, gr, b, a] = sample(band);
        const o = (y * W + x) * 4;
        img.data[o] = r;
        img.data[o + 1] = gr;
        img.data[o + 2] = b;
        img.data[o + 3] = Math.round(a * patch * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  private blitShimmer(ctx: CanvasRenderingContext2D, top: number): void {
    const src = this.oilLayer;
    if (!src) {
      return;
    }
    const { w, h, dpr, time: t } = this;
    const regionH = h - top;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (let y = 0; y < regionH; y += SHIMMER_STRIP) {
      const nearness = y / regionH;
      const amp = 0.6 + 2.6 * nearness * nearness;
      const sy = top + y;
      // rising about 25 and 35 px/s
      const offset = Math.sin(sy * 0.06 + t * 1.5) * amp + Math.sin(sy * 0.023 + t * 0.8) * amp * 0.6;
      const strip = Math.min(SHIMMER_STRIP, regionH - y);
      ctx.drawImage(src, 0, y * dpr, src.width, strip * dpr, offset - SHIMMER_PAD, sy, w + SHIMMER_PAD * 2, strip);
    }
    ctx.restore();
  }

  // a side canvas sized to just the shimmer band (plus padding left and right) for the shimmering pool
  private oilLayerContext(shimmerTop: number, regionH: number): CanvasRenderingContext2D | null {
    const width = Math.floor((this.w + SHIMMER_PAD * 2) * this.dpr);
    const height = Math.ceil(regionH * this.dpr);
    this.oilLayer ??= document.createElement('canvas');
    if (this.oilLayer.width !== width || this.oilLayer.height !== height) {
      this.oilLayer.width = width;
      this.oilLayer.height = height;
      this.oilGrads = null;
    }
    const ctx = this.oilLayer.getContext('2d');
    ctx?.setTransform(this.dpr, 0, 0, this.dpr, SHIMMER_PAD * this.dpr, -shimmerTop * this.dpr);
    return ctx;
  }

  private getOilGrads(pool: CanvasRenderingContext2D): CanvasGradient[] {
    if (this.oilGrads && this.oilGradCtx === pool) {
      return this.oilGrads;
    }
    const { h } = this;
    const stops: [string, string][] = [
      ['rgba(10, 8, 12, 0.75)', 'rgba(4, 3, 5, 0.92)'],
      ['rgba(16, 12, 18, 0.55)', 'rgba(6, 5, 8, 0.85)'],
      ['rgba(12, 10, 14, 0.35)', 'rgba(5, 4, 7, 0.72)']
    ];
    this.oilGrads = stops.map(([a, b]) => {
      const grad = pool.createLinearGradient(0, h - 105, 0, h);
      grad.addColorStop(0, a);
      grad.addColorStop(1, b);
      return grad;
    });
    this.oilGradCtx = pool;
    return this.oilGrads;
  }

  // cross-drifts two copies of the pre-baked wave tile at ~24fps so the refraction boils organically as it rises
  private animateMirage(dt: number): void {
    const nodes = this.mirageNodes();
    if (!nodes) {
      return;
    }
    if (!nodes.tile.getAttribute('href')) {
      nodes.tile.setAttribute('href', (this.mirageTileUrl ??= buildMirageTileUrl()));
    }
    if (!nodes.fade.getAttribute('href')) {
      nodes.fade.setAttribute('href', (this.mirageFadeUrl ??= buildMirageFadeUrl()));
    }
    if ((this.sinceMirage += dt) < MIRAGE_STEP) {
      return;
    }
    this.sinceMirage = 0;
    const t = this.time;
    const S = MIRAGE_TILE;
    // keep all offsets in [-S, 0] so feOffset always samples inside the padded feTile region
    const dxA = -((S - ((t * 14) % S)) % S);
    const dyA = -((t * 44) % S);
    const dxB = -(((t * 18 + S * 0.5) % S));
    const dyB = -(((t * 29 + S * 0.5) % S));
    nodes.offsetA.setAttribute('dx', dxA.toFixed(1));
    nodes.offsetA.setAttribute('dy', dyA.toFixed(1));
    nodes.offsetB.setAttribute('dx', dxB.toFixed(1));
    nodes.offsetB.setAttribute('dy', dyB.toFixed(1));
  }

  // vapor wisps rising off the oil
  private drawVapor(ctx: CanvasRenderingContext2D, dt: number): void {
    const { w, h, time: t } = this;
    const surface = h - 40;
    const maxRise = h * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.vapor) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 10) * dt;
      const rise = Math.min(1, Math.max(0, (surface - p.y) / maxRise));
      if (rise >= 1) {
        p.y = surface - Math.random() * 10;
        p.x = Math.random() * w;
        continue;
      }
      const size = 14 + rise * 46;
      ctx.globalAlpha = p.alpha * Math.sin(rise * Math.PI);
      ctx.drawImage(glowSprite(p.color, true), p.x - size / 2, p.y - size * 0.9, size, size * 1.8);
    }

    ctx.restore();
  }

  // oil beads along the bottom of the navbar; swell, drop, and land in the oil with a ripple
  private drawDrips(ctx: CanvasRenderingContext2D, dt: number, floorY: (x: number) => number): void {
    const { w, dripTop: top } = this;
    ctx.save();

    ctx.globalAlpha = 0.95;
    ctx.fillStyle = DROP_OIL;
    ctx.fillRect(0, top, w, FILM_DEPTH);
    if (!this.filmGrad || this.filmGradCtx !== ctx) {
      const film = ctx.createLinearGradient(0, 0, w, 0);
      OIL_SHEEN.forEach((c, i) => film.addColorStop(i / (OIL_SHEEN.length - 1), c));
      this.filmGrad = film;
      this.filmGradCtx = ctx;
    }
    ctx.globalAlpha = 0.35 + 0.1 * Math.sin(this.time * 0.7);
    ctx.fillStyle = this.filmGrad;
    ctx.fillRect(0, top + FILM_DEPTH - 1, w, 1);

    // splashdowns: small, faint rings that spread across the pool surface
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 1;
    this.ripples = this.ripples.filter(r => (r.age += dt) < RIPPLE_LIFE);
    for (const r of this.ripples) {
      const a = r.age / RIPPLE_LIFE;
      ctx.globalAlpha = (1 - a) * 0.35;
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, 6 + a * 42, 2 + a * 8, 0, 0, TAU);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.drips.length; i++) {
      const d = this.drips[i];
      if (!d.falling) {
        d.len = Math.min(d.max, d.len + dt * d.grow * 4);
        if (d.len >= d.max) {
          d.falling = true;
          // start falling from exactly where the dangly bulb was
          d.r = this.bulbRadius(d);
          d.y = top + d.len + d.r * 0.35;
        }
      } else {
        d.v += 700 * dt;
        d.y += d.v * dt;
        const floor = floorY(d.x);
        if (d.y >= floor) {
          this.ripples.push({ x: d.x, y: floor + 2, age: 0, color: d.glint });
          this.drips[i] = this.newDrip(false);
          continue;
        }
      }

      if (d.falling) {
        this.drawFallingDrop(ctx, d);
      } else {
        this.drawHangingDrop(ctx, d, top);
      }
    }
    ctx.restore();
  }

  private drawHangingDrop(ctx: CanvasRenderingContext2D, d: Drip, top: number): void {
    const x = d.x;
    const ripeness = d.len / d.max;
    const r = this.bulbRadius(d);
    const cy = top + d.len + r * 0.35 * ripeness;
    const base = r * 1.6 + 2;
    const neck = Math.max(0.7, r * (0.75 - 0.45 * ripeness));
    const neckY = Math.max(top + 0.5, Math.min(top + d.len * 0.5, cy - r * 0.8));

    ctx.beginPath();
    ctx.moveTo(x - base, top);
    ctx.bezierCurveTo(x - base * 0.35, top, x - neck, neckY - d.len * 0.2, x - neck, neckY);
    ctx.bezierCurveTo(x - neck, cy - r * 0.7, x - r, cy - r * 0.6, x - r, cy);
    ctx.arc(x, cy, r, Math.PI, 0, true);
    ctx.bezierCurveTo(x + r, cy - r * 0.6, x + neck, cy - r * 0.7, x + neck, neckY);
    ctx.bezierCurveTo(x + neck, neckY - d.len * 0.2, x + base * 0.35, top, x + base, top);
    ctx.closePath();
    this.shadeDrop(ctx, d, x, cy, r, top);
  }

  // the hanging bulb grows with the drop
  private bulbRadius(d: Drip): number {
    return (2.4 + d.len * 0.2) * DROP_SCALE;
  }

  // A falling drop: a teardrop, round underneath with a tail that stretches out the faster it falls.
  private drawFallingDrop(ctx: CanvasRenderingContext2D, d: Drip): void {
    const x = d.x;
    const stretch = Math.min(d.v * 0.015, 12) / 12;
    const r = d.r * (1 - 0.15 * stretch);
    const tail = r * 1.3 + stretch * 12 * DROP_SCALE;
    ctx.beginPath();
    ctx.moveTo(x, d.y - tail);
    ctx.bezierCurveTo(x + r * 0.25, d.y - tail * 0.55, x + r, d.y - r * 0.7, x + r, d.y);
    ctx.arc(x, d.y, r, 0, Math.PI, false);
    ctx.bezierCurveTo(x - r, d.y - r * 0.7, x - r * 0.25, d.y - tail * 0.55, x, d.y - tail);
    ctx.closePath();
    this.shadeDrop(ctx, d, x, d.y, r, d.y - tail);
  }

  private shadeDrop(ctx: CanvasRenderingContext2D, d: Drip, x: number, cy: number, r: number, top: number): void {
    ctx.globalAlpha = 1;
    ctx.fillStyle = DROP_OIL;
    ctx.fill();

    const rim = ctx.createLinearGradient(0, top, 0, cy + r);
    rim.addColorStop(0, `${d.glint}00`);
    rim.addColorStop(0.6, `${d.glint}00`);
    rim.addColorStop(1, `${d.glint}77`);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#efe8f6';
    ctx.beginPath();
    ctx.arc(x - r * 0.4, cy - r * 0.35, Math.max(0.8, r * 0.13), 0, TAU);
    ctx.fill();
  }

  // on reset new drips start partway done so they don't all fall at once
  private newDrip(midway: boolean): Drip {
    const max = rand(8, 16);
    return {
      x: 20 + Math.random() * Math.max(1, this.w - 40),
      len: midway ? Math.random() * max : 0,
      max,
      y: 0,
      v: 0,
      falling: false,
      r: 0,
      grow: rand(0.6, 1.6),
      glint: pick(OIL_SHEEN)
    };
  }
}

// seamless 256x256 refraction tile: R = smooth horizontal bend, G = subtle vertical bend (128 = neutral)
function buildMirageTileUrl(): string {
  const S = MIRAGE_TILE;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  if (!g) {
    return '';
  }
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    const Y = (y / S) * TAU;
    for (let x = 0; x < S; x++) {
      const X = (x / S) * TAU;
      const warp = Math.sin(X + Y * 2) * 0.7 + Math.cos(X * 2 - Y * 3 + 1.1) * 0.45;
      const rx =
        Math.sin(Y * 3 + warp * 1.1 + X) * 0.55 +
        Math.sin(Y * 5 - X * 2 + warp * 0.7 + 2.1) * 0.3 +
        Math.cos(Y * 2 + X * 3 + 0.6) * 0.15;
      const ry = Math.cos(Y * 2 + X * 2 + warp * 0.9 + 0.8) * 0.6 + Math.sin(Y * 4 - X + 1.7) * 0.4;
      const o = (y * S + x) * 4;
      d[o] = Math.round(128 + rx * 124);
      d[o + 1] = Math.round(128 + ry * 42);
      d[o + 2] = 128;
      d[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

// 1x64 vertical taper filled with neutral gray (128): opaque at top (0px shift), transparent near oil (full shift)
function buildMirageFadeUrl(): string {
  const H = 64;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) {
    return '';
  }
  const img = g.createImageData(1, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    const u = y / (H - 1);
    const k = Math.max(0, Math.min(1, 1 - u / 0.78));
    const alpha = k * k * (3 - 2 * k);
    const o = y * 4;
    d[o] = 128;
    d[o + 1] = 128;
    d[o + 2] = 128;
    d[o + 3] = Math.round(alpha * 255);
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL();
}
