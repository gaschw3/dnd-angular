// A red-figure vase frieze with dolphins and a trireme. Navigations are 'painted' onto the vase
// Also a few floaty olive leaves that I don't love that much.

import dolphinSvg from '../../../../scss-theme/images/arkhos/dolphin.svg';
import oarsSvg from '../../../../scss-theme/images/arkhos/oars.svg';
import triremeSvg from '../../../../scss-theme/images/arkhos/trireme.svg';
import waveSvg from '../../../../scss-theme/images/arkhos/wave-meander.svg';
import { rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const GLAZE = '#1a120d';
const CLAY = '#c8642b';
const FIGURE = '#d0703a';
const LEAVES = ['#d0703a', '#8a9a4e'];
const VEIN = 'rgba(26, 18, 13, 0.55)';

// the band and everything riding it drift right at this many px/s
const DRIFT = 10;
const RIM = 18;

interface Art {
  // viewBox width and height
  w: number;
  h: number;
  path: Path2D;
}

// one filled shape from an svg: all its paths, with the group's translate/scale baked in so the shape sits in
// viewBox units
function parseArt(svg: string): Art {
  const [, , w, h] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 1 1').split(/[\s,]+/).map(Number);
  const transform = /<g\b[^>]*?\stransform="([^"]+)"/.exec(svg)?.[1] ?? '';
  const t = /translate\(\s*([-\d.e]+)[\s,]+([-\d.e]+)\s*\)/.exec(transform);
  const s = /scale\(\s*([-\d.e]+)(?:[\s,]+([-\d.e]+))?\s*\)/.exec(transform);
  const matrix = new DOMMatrix()
    .translate(t ? +t[1] : 0, t ? +t[2] : 0)
    .scale(s ? +s[1] : 1, s ? +(s[2] ?? s[1]) : 1);
  const path = new Path2D();
  for (const m of svg.matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)) {
    path.addPath(new Path2D(m[1]), matrix);
  }
  return { w, h, path };
}

let art: { dolphin: Art; trireme: Art; oars: Art; wave: Art } | null = null;
const getArt = () => (art ??= { dolphin: parseArt(dolphinSvg), trireme: parseArt(triremeSvg), oars: parseArt(oarsSvg), wave: parseArt(waveSvg) });

// one wave cut cleanly from the middle of the wave-meander strip (its fourth period), so it repeats without a seam;
// in viewBox units, the strip's first period starts 0.0539 in
const WAVE_PERIOD = 18.67074;
const WAVE_X0 = 0.0539 + 3 * WAVE_PERIOD;

interface WaveTile {
  canvas: HTMLCanvasElement;
  // size in css px
  w: number;
  h: number;
  dpr: number;
  patterns: WeakMap<CanvasRenderingContext2D, CanvasPattern | null>;
}

const waveTiles = new Map<string, WaveTile>();

// one period of the band's waves, height px tall, in the given color, at device resolution
function waveTile(height: number, color: string, dpr: number): WaveTile {
  const key = `${height}:${color}:${dpr}`;
  let tile = waveTiles.get(key);
  if (!tile) {
    const wave = getArt().wave;
    const w = Math.round((WAVE_PERIOD * height) / wave.h);
    const k = w / WAVE_PERIOD;
    const canvas = document.createElement('canvas');
    canvas.width = w * dpr;
    canvas.height = Math.round(wave.h * k * dpr);
    const g = canvas.getContext('2d');
    if (g) {
      g.scale(k * dpr, k * dpr);
      g.translate(-WAVE_X0, 0);
      g.fillStyle = color;
      g.fill(wave.path);
    }
    tile = { canvas, w, h: canvas.height / dpr, dpr, patterns: new WeakMap() };
    waveTiles.set(key, tile);
  }
  return tile;
}

// a dolphin about width px long, nose to the right, centered on the origin
function drawDolphin(ctx: CanvasRenderingContext2D, width: number): void {
  const a = getArt().dolphin;
  const k = width / a.w;
  ctx.rotate(0.18);
  ctx.scale(k, k);
  ctx.translate(-a.w / 2, -a.h / 2);
  ctx.fill(a.path);
}

// a trireme about width px long, its keel on the origin, with the oars sweeping through a stroke
function drawTrireme(ctx: CanvasRenderingContext2D, width: number, t: number): void {
  const { trireme, oars } = getArt();
  const k = width / trireme.w;
  const sweep = Math.sin(t * 2.6);
  ctx.scale(k, k);
  ctx.translate(-trireme.w / 2, -338);
  // the oars rake forward and back, and dip a little at the catch
  ctx.save();
  ctx.translate(118, 282);
  ctx.transform(1, 0, sweep * 0.3, 1, 0, 0);
  ctx.scale(0.72, 0.72 * (0.93 + 0.07 * Math.cos(t * 2.6)));
  ctx.fill(oars.path);
  ctx.restore();
  ctx.fill(trireme.path);
}

interface Leaf {
  x: number;
  y: number;
  vy: number;
  sway: number;
  phase: number;
  speed: number;
  size: number;
  color: string;
}

interface Dolphin {
  x0: number;
  // when its leap starts
  t0: number;
  span: number;
  lift: number;
  len: number;
}

const LEAP = 1.8;

export class GreekEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private time = 0;
  private dpr = 1;
  private top = 0;
  private leaves: Leaf[] = [];
  private pod: Dolphin[] = [];
  private nextPod = 0;
  private ship: { x: number } | null = null;
  private nextShip = 0;
  // the figures inside the band are drawn here first (sized to the band only), then recolored
  private layer: HTMLCanvasElement | null = null;
  private bandHeight = 0;
  private waveOffset = 0;
  private waveMatrix = new DOMMatrix();

  dispose(): void {
    this.layer = null;
  }

  reset({ width: w, height: h, dpr, navBottom }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.top = navBottom + RIM;
    this.leaves = Array.from({ length: w < 700 ? 4 : 8 }, () => this.leaf(true));
    this.pod = [];
    this.nextPod = rand(1, 2.5);
    this.ship = null;
    this.nextShip = 3;
  }

  private leaf(anywhere: boolean): Leaf {
    return {
      x: rand(0, this.w),
      y: anywhere ? rand(this.top + 40, this.h * 0.75) : this.top,
      vy: rand(16, 28),
      sway: rand(18, 34),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.6, 1.1),
      size: rand(9, 13),
      color: Math.random() < 0.45 ? LEAVES[0] : LEAVES[1]
    };
  }

  draw({ ctx, dt }: EffectFrame): void {
    const t = (this.time += dt);
    const { w, h } = this;
    const bandH = Math.round(Math.max(44, Math.min(60, h * 0.085)));
    const top = h - bandH;
    ctx.save();

    // olive leaves, painted flat like figures on a pot
    for (const p of this.leaves) {
      p.y += p.vy * dt;
      p.x += Math.sin(t * p.speed + p.phase) * p.sway * dt;
      if (p.y > top - 4) {
        Object.assign(p, this.leaf(false));
      }
      const fade = Math.min(1, (top - p.y) / 60, (p.y - this.top) / 30);
      if (fade <= 0) {
        continue;
      }
      const s = p.size;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(0.6 + Math.sin(t * p.speed + p.phase) * 0.7);
      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.quadraticCurveTo(0, -s * 0.42, s, 0);
      ctx.quadraticCurveTo(0, s * 0.42, -s, 0);
      ctx.fill();
      ctx.strokeStyle = VEIN;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-s * 0.8, 0);
      ctx.lineTo(s * 0.8, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // the band: black waves on clay, scrolling right
    const tile = waveTile(bandH, GLAZE, this.dpr);
    this.bandHeight = bandH;
    this.waveOffset = (t * DRIFT) % tile.w;
    ctx.fillStyle = CLAY;
    ctx.fillRect(0, top, w, h - top);
    this.fillWaves(ctx, tile, top);

    // pods of dolphins leaping out of the band and diving back in
    if ((this.nextPod -= dt) <= 0) {
      const n = 1 + Math.floor(rand(0, 3));
      const x0 = rand(0.05, 0.7) * w;
      for (let i = 0; i < n; i++) {
        this.pod.push({ x0: x0 + i * rand(40, 60), t0: t + i * rand(0.25, 0.45), span: rand(140, 190), lift: rand(60, 90), len: rand(62, 78) });
      }
      this.nextPod = rand(3.5, 7);
    }
    this.pod = this.pod.filter(d => t - d.t0 < LEAP);

    // now and then a trireme rows along the band, its keel on the top rail and its oars in the waves
    if (!this.ship && (this.nextShip -= dt) <= 0) {
      this.ship = { x: -120 };
    }
    const ship = this.ship;
    let shipY = 0;
    if (ship) {
      ship.x += 26 * dt;
      shipY = top + bandH * 0.12 + Math.sin(t * 0.9 + ship.x * 0.004) * 1.5;
    }

    const activeDolphins = this.pod.filter(d => t >= d.t0);
    if (activeDolphins.length > 0 || ship) {
      const drawFigures = (c: CanvasRenderingContext2D, color: string) => {
        c.fillStyle = color;
        for (const d of activeDolphins) {
          const u = (t - d.t0) / LEAP;
          const x = d.x0 + d.span * u + (t - d.t0) * DRIFT;
          const y = top + bandH * 0.7 - Math.sin(Math.PI * u) * d.lift;
          const angle = Math.atan2(-Math.cos(Math.PI * u) * Math.PI * d.lift, d.span);
          c.save();
          c.translate(x, y);
          c.rotate(angle);
          drawDolphin(c, d.len);
          c.restore();
        }
        if (ship) {
          c.save();
          c.translate(ship.x, shipY);
          c.rotate(Math.sin(t * 1.1) * 0.02);
          drawTrireme(c, 200, t);
          c.restore();
        }
      };
      this.drawBandFigures(ctx, top, bandH, drawFigures);
    }

    if (ship && ship.x > w + 140) {
      this.ship = null;
      this.nextShip = rand(16, 26);
    }

    ctx.restore();
  }

  // the band's waves, color as baked into the tile, scrolled to the current offset
  private fillWaves(ctx: CanvasRenderingContext2D, tile: WaveTile, top: number): void {
    let pattern = tile.patterns.get(ctx);
    if (pattern === undefined) {
      pattern = ctx.createPattern(tile.canvas, 'repeat-x');
      tile.patterns.set(ctx, pattern);
    }
    if (!pattern) {
      return;
    }
    const inv = 1 / tile.dpr;
    this.waveMatrix.a = inv;
    this.waveMatrix.b = 0;
    this.waveMatrix.c = 0;
    this.waveMatrix.d = inv;
    this.waveMatrix.e = this.waveOffset;
    this.waveMatrix.f = top;
    pattern.setTransform(this.waveMatrix);
    ctx.fillStyle = pattern;
    ctx.fillRect(0, top, this.w, tile.h);
  }

  // draws all figures in clay above the band, and batches them inside the band with the band's colors swapped
  private drawBandFigures(ctx: CanvasRenderingContext2D, top: number, bandH: number, draw: (c: CanvasRenderingContext2D, color: string) => void): void {
    const lw = Math.ceil(this.w * this.dpr);
    const lh = Math.ceil(bandH * this.dpr);
    const layer = (this.layer ??= document.createElement('canvas'));
    if (layer.width !== lw || layer.height !== lh) {
      layer.width = lw;
      layer.height = lh;
    }
    const g = layer.getContext('2d');
    if (g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, lw, lh);
      // map world y=top to y=0 on the band-sized scratch layer
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, -top * this.dpr);
      draw(g, GLAZE);
      // fill the figures' silhouettes inside the band with a glaze ground and clay waves
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = GLAZE;
      g.fillRect(0, top, this.w, bandH);
      g.globalCompositeOperation = 'source-atop';
      this.fillWaves(g, waveTile(this.bandHeight, CLAY, this.dpr), top);
      ctx.drawImage(layer, 0, top, lw / this.dpr, lh / this.dpr);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.w, top);
    ctx.clip();
    draw(ctx, FIGURE);
    ctx.restore();
  }
}
