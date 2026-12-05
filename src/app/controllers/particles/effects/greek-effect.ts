// A red-figure vase frieze with dolphins and a trireme. Navigations are 'painted' onto the vase.
// Above the band: self-painting Attic wind curls and unfurling ivy & palmette vines along the side borders.

import dolphinSvg from '../../../../scss-theme/images/arkhos/dolphin.svg';
import oarsSvg from '../../../../scss-theme/images/arkhos/oars.svg';
import triremeSvg from '../../../../scss-theme/images/arkhos/trireme.svg';
import waveSvg from '../../../../scss-theme/images/arkhos/wave-meander.svg';
import { TAU, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

const GLAZE = '#1a120d';
const CLAY = '#c8642b';
const FIGURE = '#d0703a';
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
  // the oars row
  ctx.save();
  ctx.translate(118, 282);
  ctx.transform(1, 0, sweep * 0.3, 1, 0, 0);
  ctx.scale(0.72, 0.72 * (0.9 - 0.1 * Math.cos(t * 2.6)));
  ctx.fill(oars.path);
  ctx.restore();
  ctx.fill(trireme.path);
}

interface SampledCurve {
  pts: [number, number][];
  cum: number[];
  total: number;
}

interface WindCurl {
  x: number;
  y: number;
  curve: SampledCurve;
  age: number;
  life: number;
}

interface VineLeaf {
  // normalized position along the stem [0..1]
  at: number;
  x: number;
  y: number;
  angle: number;
  size: number;
}

interface BorderVine {
  side: number;
  stem: SampledCurve;
  leaves: VineLeaf[];
  tipX: number;
  tipY: number;
  tipAngle: number;
  age: number;
  life: number;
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
  private curls: WindCurl[] = [];
  private nextCurl = 0;
  private vines: BorderVine[] = [];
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
    this.curls = [];
    this.nextCurl = rand(1.2, 2.8);
    // side-border vines: left only on narrow screens, left & right staggered on wide screens
    this.vines = w >= 768 ? [this.newVine(1, rand(0, 0.18)), this.newVine(-1, rand(0.48, 0.68))] : [this.newVine(1, rand(0, 0.25))];
    this.pod = [];
    this.nextPod = rand(1, 2.5);
    this.ship = null;
    this.nextShip = 3;
  }

  draw({ ctx, dt }: EffectFrame): void {
    const t = (this.time += dt);
    const { w, h } = this;
    const bandH = Math.round(Math.max(44, Math.min(60, h * 0.085)));
    const top = h - bandH;
    ctx.save();

    this.drawBorderVines(ctx, dt);
    this.drawWindCurls(ctx, dt, top);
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

  // Spiral brushstrokes that roll then unroll themselves from the tail
  private drawWindCurls(ctx: CanvasRenderingContext2D, dt: number, bandTop: number): void {
    if (this.curls.length < 2 && (this.nextCurl -= dt) <= 0) {
      this.curls.push(this.newWindCurl(bandTop));
      this.nextCurl = rand(3.4, 6);
    }
    this.curls = this.curls.filter(c => (c.age += dt) < c.life);
    if (!this.curls.length) {
      return;
    }

    ctx.save();
    ctx.strokeStyle = FIGURE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    for (const c of this.curls) {
      c.x += DRIFT * 0.75 * dt;
      const u = c.age / c.life;
      const head = easeOutCubic(Math.min(1, u / 0.52));
      const tail = easeInOutCubic(Math.max(0, (u - 0.38) / 0.62));
      if (head <= tail + 0.005) {
        continue;
      }
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.globalAlpha = 0.62 * Math.min(1, u * 6, (1 - u) * 5);
      strokeCurveSlice(ctx, c.curve, tail * c.curve.total, head * c.curve.total);
      ctx.restore();
    }
    ctx.restore();
  }

  private newWindCurl(bandTop: number): WindCurl {
    const flip = Math.random() < 0.5 ? 1 : -1;
    const len = rand(140, 210);
    const radius = rand(22, 32);
    const minY = this.top + 54;
    const maxY = Math.max(minY + 40, bandTop - 72);
    let y = rand(minY, maxY);
    // keep a second curl well separated vertically from any active curl
    for (let attempt = 0; attempt < 5 && this.curls.some(c => Math.abs(c.y - y) < 110); attempt++) {
      y = rand(minY, maxY);
    }
    return {
      x: rand(this.w * 0.1, Math.max(this.w * 0.15, this.w * 0.76 - len)),
      y,
      curve: buildWindSpiral(len, radius, flip),
      age: 0,
      life: rand(4.5, 6.2)
    };
  }

  // terracotta ivy vines and palmette blooms along the side margins
  private drawBorderVines(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save();
    for (let i = 0; i < this.vines.length; i++) {
      const v = this.vines[i];
      v.age += dt;
      if (v.age < 0) {
        continue;
      }
      if (v.age >= v.life) {
        this.vines[i] = this.newVine(v.side, 0, rand(1.5, 5));
        continue;
      }
      const u = v.age / v.life;
      // unhurried climb over the first 56% of life, then the palmette blooms at the crown
      const grow = easeOutCubic(Math.min(1, u / 0.56));
      const fade = u > 0.84 ? Math.max(0, 1 - (u - 0.84) / 0.16) : Math.min(1, u / 0.06);
      if (fade <= 0.005) {
        continue;
      }

      ctx.globalAlpha = 0.66 * fade;
      ctx.strokeStyle = FIGURE;
      ctx.lineWidth = 2.3;
      ctx.lineCap = 'round';
      strokeCurveSlice(ctx, v.stem, 0, grow * v.stem.total);

      // ivy leaves open steadily as the growing tip passes each node
      for (const lf of v.leaves) {
        const open = Math.max(0, Math.min(1, (grow - lf.at) / 0.14));
        if (open <= 0.01) {
          continue;
        }
        drawIvyLeaf(ctx, lf.x, lf.y, lf.size * easeOutCubic(open), lf.angle, 0.72 * fade);
      }

      // 7-petal Attic palmette blooms at the crown once the vine finishes climbing
      const bloom = Math.max(0, Math.min(1, (u - 0.54) / 0.2));
      if (bloom > 0.01) {
        drawPalmette(ctx, v.tipX, v.tipY, 22 * easeOutCubic(bloom), v.tipAngle, 0.76 * fade);
      }
    }
    ctx.restore();
  }

  private newVine(side: number, initialPhase: number, restSeconds = 0): BorderVine {
    // sprout directly off the 2px inner clay frame line then grow upward
    const borderX = side === 1 ? 19 : this.w - 19;
    const minY = this.top + 42;
    const maxY = Math.max(minY + 220, this.h - 100);
    const span = maxY - minY;
    const height = Math.min(span * 0.88, rand(300, 480));
    const up = Math.random() < 0.55;
    const dir = up ? -1 : 1;
    const startY = up ? rand(minY + height, maxY) : rand(minY, maxY - height);

    const pts: [number, number][] = [];
    const steps = 48;
    const waves = rand(2.4, 3.6);
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const peel = easeOutCubic(Math.min(1, f / 0.14));
      const inward = peel * (18 + (1 - Math.cos(f * Math.PI * waves)) * 9 + f * 10);
      pts.push([borderX + side * inward, startY + dir * f * height]);
    }
    const stem = sampleCurve(pts);
    const leafCount = 3 + Math.floor(Math.random() * 4);
    const leaves: VineLeaf[] = Array.from({ length: leafCount }, (_, idx) => {
      const at = 0.18 + ((idx + 0.5) / leafCount) * 0.68 + rand(-0.02, 0.02);
      const [x, y] = sampleAt(stem, at * stem.total);
      const outDir = idx % 2 === 0 ? side : -side * 0.45;
      const angle = Math.atan2(dir * 0.52, outDir);
      return { at, x, y, angle, size: rand(11.5, 15) };
    });

    const [tipX, tipY] = pts[pts.length - 1];
    const [prevX, prevY] = pts[pts.length - 2];
    const life = rand(20, 27);
    return {
      side,
      stem,
      leaves,
      tipX,
      tipY,
      tipAngle: Math.atan2(tipY - prevY, tipX - prevX),
      age: restSeconds > 0 ? -restSeconds : initialPhase * life,
      life
    };
  }
}

function easeOutCubic(x: number): number {
  const t = 1 - x;
  return 1 - t * t * t;
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function sampleCurve(pts: [number, number][]): SampledCurve {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  return { pts, cum, total };
}

function sampleAt(curve: SampledCurve, dist: number): [number, number] {
  const { pts, cum } = curve;
  if (dist <= 0) return pts[0];
  if (dist >= curve.total) return pts[pts.length - 1];
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= dist) {
      const span = cum[i] - cum[i - 1] || 1;
      const k = (dist - cum[i - 1]) / span;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
    }
  }
  return pts[pts.length - 1];
}

function strokeCurveSlice(ctx: CanvasRenderingContext2D, curve: SampledCurve, from: number, to: number): void {
  const { pts, cum } = curve;
  if (to <= from) return;
  const start = sampleAt(curve, from);
  const end = sampleAt(curve, to);
  ctx.beginPath();
  ctx.moveTo(start[0], start[1]);
  for (let i = 1; i < cum.length - 1; i++) {
    if (cum[i] > from && cum[i] < to) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.lineTo(end[0], end[1]);
  ctx.stroke();
}

// long horizontal line into a volute spiral
function buildWindSpiral(len: number, radius: number, flip: number): SampledCurve {
  const pts: [number, number][] = [];
  const leadSteps = 18;
  for (let i = 0; i <= leadSteps; i++) {
    const f = i / leadSteps;
    pts.push([f * len, Math.sin(f * Math.PI) * -9 * flip]);
  }
  const cx = len;
  const cy = -radius * flip;
  const startAngle = flip > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
  const spiralSteps = 28;
  const turns = 1.35 * TAU;
  for (let i = 1; i <= spiralSteps; i++) {
    const f = i / spiralSteps;
    const a = startAngle - flip * f * turns;
    const r = radius * (1 - f * 0.82);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return sampleCurve(pts);
}

// heart-shaped ivy leaf with a vein
function drawIvyLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, angle: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = FIGURE;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-s * 0.15, -s * 0.72, s * 0.65, -s * 0.65, s * 1.25, 0);
  ctx.bezierCurveTo(s * 0.65, s * 0.65, -s * 0.15, s * 0.72, 0, 0);
  ctx.fill();
  ctx.strokeStyle = VEIN;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(s * 0.1, 0);
  ctx.lineTo(s * 0.95, 0);
  ctx.stroke();
  ctx.restore();
}

// 7-petal palmette cradled by volutes with a separated heart
function drawPalmette(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, angle: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;

  // twin curling volute scrolls flanking the stem
  ctx.strokeStyle = FIGURE;
  ctx.lineWidth = Math.max(1.5, s * 0.095);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const side of [-1, 1]) {
    const cx = -s * 0.14;
    const cy = side * s * 0.34;
    const r0 = s * 0.22;
    const startAngle = -side * Math.PI * 0.5;
    ctx.moveTo(-s * 0.24, side * s * 0.02);
    for (let i = 0; i <= 18; i++) {
      const f = i / 18;
      const a = startAngle + side * f * TAU * 1.15;
      const r = r0 * (1 - f * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  }
  ctx.stroke();

  // single fill for the heart and petals so translucent terracotta never doubles up
  ctx.fillStyle = FIGURE;
  ctx.beginPath();
  ctx.arc(s * 0.06, 0, s * 0.13, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.closePath();

  // petals
  const petals = [-0.98, -0.65, -0.33, 0, 0.33, 0.65, 0.98];
  const base = s * 0.28;
  for (let i = 0; i < petals.length; i++) {
    const a = petals[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const len = s * 0.86 * (1 - Math.abs(i - 3) * 0.13);
    const w = s * 0.14;
    const bx = base * ca;
    const by = base * sa;
    const tx = (base + len) * ca;
    const ty = (base + len) * sa;
    const mx = (base + len * 0.6) * ca;
    const my = (base + len * 0.6) * sa;
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(mx + sa * w, my - ca * w, tx, ty);
    ctx.quadraticCurveTo(mx - sa * w, my + ca * w, bx, by);
  }
  ctx.fill();

  ctx.restore();
}
