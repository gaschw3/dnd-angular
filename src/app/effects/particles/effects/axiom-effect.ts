// Brass gears and a grid with a ticking pendulum.
// Cursor is replaced by a reticle that snaps to the grid.

import { TAU, glowSprite, rand } from './effect-utils';
import { EffectFrame, EffectLayout, ThemeEffect } from './theme-effect';

// seconds between ticks
const BEAT = 1;
// how long each escapement step takes to ease forward and settle
const STEP_TIME = 0.32;
// background grid spacing
const CELL = 30;
const SNAP = CELL / 2;

// element size modifiers; gear size, pendulum bob size, pendulum widest swing in rads, pendulum length
const MOD = 4.3;
const BOB = 21;
const SWING = 0.32;
const PENDULUM_LENGTH = 0.58;

const BRASS = '#c9a25a';
const COPPER = '#c9733e';
const GOLD_GLINT = '#ffd27a';
const LAW_BLUE = '#7fc4ff';
const GRID_DOT = '#5d6f82';

interface Gear {
  x: number;
  y: number;
  teeth: number;
  r: number;
  dir: number;
  ratio: number;
  phase: number;
  // pre-baked local paths centered at (0, 0) so each frame only translates and rotates
  teethPath: Path2D;
  spokesPath: Path2D;
  rimPath: Path2D;
}

interface Mote {
  cx: number;
  cy: number;
  px: number;
  py: number;
  dx: number;
  dy: number;
}

export class AxiomEffect implements ThemeEffect {
  private w = 0;
  private h = 0;
  private top = 0;
  private pivotX = 0;
  private time = 0;
  private lastStep = -1;
  private gears: Gear[] = [];
  private motes: Mote[] = [];
  private ruledLines = new Path2D();
  private dialPath: Path2D | null = null;
  private heartbeatGrad: CanvasGradient | null = null;
  private heartbeatGradCtx: CanvasRenderingContext2D | null = null;

  private pointer: { x: number; y: number } | null = null;
  private reticle = { x: 0, y: 0, gx: NaN, gy: NaN, click: 9 };

  dispose(): void {
    this.heartbeatGrad = null;
    this.heartbeatGradCtx = null;
  }

  reset({ width: w, height: h, navBottom }: EffectLayout): void {
    this.w = w;
    this.h = h;
    this.heartbeatGrad = null;
    // the grid starts on the first row below the navbar, so it lines up with the page
    this.top = Math.ceil(Math.max(0, navBottom) / CELL) * CELL;
    const below = h - this.top;

    const reach = Math.sin(SWING) * h * PENDULUM_LENGTH + BOB + 8;
    this.pivotX = Math.min(w * 0.33, Math.max(w * 0.18, reach));

    this.gears = [
      ...this.gearTrain(w * 0.86, h * 0.8, [[48, 0], [20, Math.PI * 1.08], [30, Math.PI * 0.95], [14, Math.PI * 1.25], [24, Math.PI * 1.05]]),
      ...this.gearTrain(this.pivotX - w * 0.04, this.top + below * 0.22, [[26, 0], [16, -0.2], [22, 0.35]])
    ];

    // bake static ruled grid lines and the big clock dial once per resize
    const lines = new Path2D();
    for (let x = CELL / 2; x < w; x += CELL * 4) {
      lines.moveTo(x, this.top);
      lines.lineTo(x, h);
    }
    for (let y = this.top; y < h; y += CELL * 4) {
      lines.moveTo(0, y);
      lines.lineTo(w, y);
    }
    this.ruledLines = lines;

    const big = this.gears[0];
    if (big) {
      const dial = new Path2D();
      const dialR = big.r + MOD * 5;
      for (let k = 0; k < 60; k++) {
        const a = (k * TAU) / 60 - Math.PI / 2;
        const len = k % 5 ? 7 : 15;
        dial.moveTo(big.x + Math.cos(a) * dialR, big.y + Math.sin(a) * dialR);
        dial.lineTo(big.x + Math.cos(a) * (dialR + len), big.y + Math.sin(a) * (dialR + len));
      }
      this.dialPath = dial;
    } else {
      this.dialPath = null;
    }

    const moteCount = Math.round(Math.min(24, Math.max(10, (w * h) / 80000)));
    this.motes = Array.from({ length: moteCount }, () => {
      const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
      const cx = Math.floor(rand(0, w / CELL));
      const cy = Math.floor(rand(0, below / CELL));
      return { cx, cy, px: cx, py: cy, dx, dy };
    });
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
  }

  pointerLeave(): void {
    this.pointer = null;
  }

  draw({ ctx, cursor, dt }: EffectFrame): void {
    this.time += dt;
    const steps = Math.floor(this.time / BEAT);
    const since = this.time - steps * BEAT;
    if (steps !== this.lastStep) {
      this.lastStep = steps;
      this.stepMotes();
    }
    // four beat cycle: grid pulse, a rest, heartbeat, rest.
    // gears, hand, motes and pendulum move every beat
    const cycle = this.time % (BEAT * 4);
    const kick = cycle >= BEAT * 2 ? this.swell(cycle - BEAT * 2) : 0;

    ctx.save();
    this.drawGrid(ctx);
    this.drawPendulum(ctx);
    this.drawGears(ctx, steps, since, kick);
    this.drawMotes(ctx, since);
    this.drawHeartbeat(ctx, kick);
    ctx.restore();

    if (cursor) {
      this.drawCursor(cursor, dt);
    }
  }

  // the cursor of Law: snaps to the grid and pings it if it touches a dot
  private drawCursor(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.clearRect(0, 0, this.w, this.h);
    const p = this.pointer;
    if (!p) {
      this.reticle.gx = NaN;
      return;
    }
    const r = this.reticle;
    const gx = Math.round((p.x - CELL / 2) / SNAP) * SNAP + CELL / 2;
    const gy = Math.round((p.y - this.top) / SNAP) * SNAP + this.top;
    if (gx !== r.gx || gy !== r.gy) {
      if (Number.isNaN(r.gx)) {
        r.x = gx;
        r.y = gy;
      }
      r.gx = gx;
      r.gy = gy;
      const onDot = (gx - CELL / 2) % CELL === 0 && (gy - this.top) % CELL === 0 && gy >= this.top;
      if (onDot) r.click = 0;
    }
    const follow = Math.min(1, dt * 32);
    r.x += (gx - r.x) * follow;
    r.y += (gy - r.y) * follow;
    r.click += dt;

    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = '#d9b56a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      ctx.moveTo(a * 10, b * 10);
      ctx.lineTo(a * 14, b * 14);
    }
    ctx.stroke();
    ctx.fillStyle = LAW_BLUE;
    ctx.fillRect(-1.5, -1.5, 3, 3);
    if (r.click < 0.25) {
      const a = r.click / 0.25;
      ctx.globalAlpha = (1 - a) * 0.75;
      ctx.strokeStyle = LAW_BLUE;
      ctx.beginPath();
      ctx.arc(0, 0, 7 + a * 10, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  // pulse lighting over the css dot grid (only draws dots inside the active wave ring)
  private drawGrid(ctx: CanvasRenderingContext2D): void {
    const { w, h, top } = this;
    const ox = w * 0.5;
    const oy = top + (h - top) * 0.5;
    // an unhurried ring with a soft, wide edge
    const speed = Math.max(200, Math.hypot(w, h) * 0.23);
    const wave = (this.time % (BEAT * 4)) * speed;
    const reach = Math.max(0, 1 - wave / (speed * 2));

    if (reach > 0.01) {
      const band = 140;
      const minR = Math.max(0, wave - band);
      const maxR = wave + band;
      const minR2 = minR * minR;
      const maxR2 = maxR * maxR;
      const yStart = Math.max(top, top + Math.floor((oy - maxR - top) / CELL) * CELL);
      const yEnd = Math.min(h, oy + maxR);
      const xStart = Math.max(CELL / 2, CELL / 2 + Math.floor((ox - maxR - CELL / 2) / CELL) * CELL);
      const xEnd = Math.min(w, ox + maxR);

      ctx.globalCompositeOperation = 'lighter';
      for (let y = yStart; y < yEnd; y += CELL) {
        const dy = y - oy;
        const dy2 = dy * dy;
        for (let x = xStart; x < xEnd; x += CELL) {
          const dx = x - ox;
          const d2 = dx * dx + dy2;
          if (d2 < minR2 || d2 > maxR2) {
            continue;
          }
          const delta = (Math.sqrt(d2) - wave) / 55;
          const near = Math.exp(-delta * delta) * reach;
          if (near < 0.02) {
            continue;
          }
          ctx.globalAlpha = Math.min(1, 0.95 * near);
          ctx.fillStyle = near > 0.12 ? LAW_BLUE : GRID_DOT;
          if (near > 0.35) {
            ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
          } else {
            ctx.fillRect(x - 1, y - 1, 2, 2);
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // faint ruled lines every fourth cell
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = LAW_BLUE;
    ctx.lineWidth = 1;
    ctx.stroke(this.ruledLines);
  }

  private drawPendulum(ctx: CanvasRenderingContext2D): void {
    const swing = Math.sin((this.time * Math.PI) / BEAT) * SWING;
    const px = this.pivotX;
    const py = 0;
    const len = this.h * PENDULUM_LENGTH;
    const bx = px + Math.sin(swing) * len;
    const by = py + Math.cos(swing) * len;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.fillStyle = '#1a2633';
    ctx.beginPath();
    ctx.arc(bx, by, BOB, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(bx, by, BOB * 0.4, 0, TAU);
    ctx.stroke();
  }

  private drawGears(ctx: CanvasRenderingContext2D, steps: number, since: number, kick: number): void {
    const baseStep = TAU / 48;
    const pos = this.escapement(steps, since);

    for (const g of this.gears) {
      const ang = g.phase + g.dir * pos * baseStep * g.ratio;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = BRASS;
      ctx.fill(g.teethPath);
      ctx.globalAlpha = 0.42 + 0.25 * kick;
      ctx.strokeStyle = g.teeth >= 30 ? BRASS : COPPER;
      ctx.lineWidth = 1.4;
      ctx.stroke(g.teethPath);

      // spokes, hub and rim
      ctx.globalAlpha = 0.35;
      ctx.stroke(g.spokesPath);
      ctx.globalAlpha = 0.18;
      ctx.stroke(g.rimPath);
      ctx.restore();
    }

    // a 'clock' wheel around the biggest gear
    const big = this.gears[0];
    if (big && this.dialPath) {
      const dialR = big.r + MOD * 5;
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = BRASS;
      ctx.lineWidth = 1.4;
      ctx.stroke(this.dialPath);
      const hand = (pos * TAU) / 60 - Math.PI / 2;
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = LAW_BLUE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(big.x, big.y);
      ctx.lineTo(big.x + Math.cos(hand) * (dialR + 11), big.y + Math.sin(hand) * (dialR + 11));
      ctx.stroke();
    }

    // some gears glow with the heartbeat
    if (kick > 0.002) {
      const glint = glowSprite(GOLD_GLINT);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = kick * 0.42;
      for (const g of this.gears) {
        if (g.teeth >= 30) {
          ctx.drawImage(glint, g.x - g.r * 0.4, g.y - g.r * 0.4, g.r * 0.8, g.r * 0.8);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // motes move around once per beat (right angles only, obviously)
  private drawMotes(ctx: CanvasRenderingContext2D, since: number): void {
    const e = Math.min(1, since / STEP_TIME);
    const ease = 1 - Math.pow(1 - e, 3);
    const moteSprite = glowSprite(LAW_BLUE);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85;
    for (const m of this.motes) {
      const x = (m.px + (m.cx - m.px) * ease) * CELL + CELL / 2;
      const y = (m.py + (m.cy - m.py) * ease) * CELL + this.top;
      ctx.drawImage(moteSprite, x - 11, y - 11, 22, 22);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private stepMotes(): void {
    const cols = this.w / CELL;
    const rows = (this.h - this.top) / CELL;
    for (const m of this.motes) {
      if (Math.random() < 0.3) {
        const turn = Math.random() < 0.5 ? 1 : -1;
        [m.dx, m.dy] = [m.dy * turn, -m.dx * turn];
      }
      m.px = m.cx;
      m.py = m.cy;
      m.cx += m.dx;
      m.cy += m.dy;
      if (m.cx < 0 || m.cx > cols || m.cy < 0 || m.cy > rows) {
        m.dx *= -1;
        m.dy *= -1;
        m.cx += m.dx * 2;
        m.cy += m.dy * 2;
      }
    }
  }

  private drawHeartbeat(ctx: CanvasRenderingContext2D, kick: number): void {
    const { w, h } = this;
    if (!this.heartbeatGrad || this.heartbeatGradCtx !== ctx) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      grad.addColorStop(0, 'rgba(60, 140, 220, 0)');
      grad.addColorStop(1, 'rgba(60, 140, 220, 1)');
      this.heartbeatGrad = grad;
      this.heartbeatGradCtx = ctx;
    }
    ctx.globalAlpha = 0.04 + 0.24 * kick;
    ctx.fillStyle = this.heartbeatGrad;
    ctx.fillRect(0, 0, w, h);
  }

  private swell(since: number): number {
    const PEAK = 0.45;
    const x = since / PEAK;
    // taper the tail smoothly to 0 by the end of the 2-beat window so the cycle doesn't snap off
    const t = Math.max(0, Math.min(1, (BEAT * 2 - since) / BEAT));
    const fade = t * t * (3 - 2 * t);
    return x * Math.exp(1 - x) * fade;
  }

  private escapement(steps: number, since: number): number {
    const e = Math.min(1, since / STEP_TIME);
    return steps + 1 + 2.2 * Math.pow(e - 1, 3) + 1.2 * Math.pow(e - 1, 2);
  }

  private gearTrain(x: number, y: number, specs: [number, number][]): Gear[] {
    const train: Gear[] = [];
    let prev: Gear | null = null;
    for (const [teeth, angle] of specs) {
      const r = (teeth * MOD) / 2;
      let gx = x;
      let gy = y;
      if (prev) {
        const d = prev.r + r + 1.5;
        gx = prev.x + Math.cos(angle) * d;
        gy = prev.y + Math.sin(angle) * d;
      }
      const gear: Gear = {
        x: gx,
        y: gy,
        teeth,
        r,
        dir: prev ? -prev.dir : 1,
        ratio: prev ? (prev.ratio * prev.teeth) / teeth : 1,
        phase: prev ? Math.PI / teeth - (prev.phase * prev.teeth) / teeth : 0,
        teethPath: buildTeethPath(teeth, r),
        spokesPath: buildSpokesPath(teeth, r),
        rimPath: buildRimPath(r)
      };
      train.push(gear);
      prev = gear;
    }
    return train;
  }
}

function buildTeethPath(teeth: number, r: number): Path2D {
  const path = new Path2D();
  const outer = r + MOD * 0.9;
  const inner = r - MOD * 0.9;
  const tooth = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * tooth;
    const t0 = a - tooth * 0.5;
    const t1 = a - tooth * 0.25;
    const t2 = a - tooth * 0.15;
    const t3 = a + tooth * 0.15;
    const t4 = a + tooth * 0.25;
    if (i === 0) path.moveTo(Math.cos(t0) * inner, Math.sin(t0) * inner);
    else path.lineTo(Math.cos(t0) * inner, Math.sin(t0) * inner);
    path.lineTo(Math.cos(t1) * inner, Math.sin(t1) * inner);
    path.lineTo(Math.cos(t2) * outer, Math.sin(t2) * outer);
    path.lineTo(Math.cos(t3) * outer, Math.sin(t3) * outer);
    path.lineTo(Math.cos(t4) * inner, Math.sin(t4) * inner);
  }
  path.closePath();
  return path;
}

function buildSpokesPath(teeth: number, r: number): Path2D {
  const path = new Path2D();
  const spokes = teeth >= 30 ? 6 : 4;
  const rim = r - MOD * 1.6;
  for (let k = 0; k < spokes; k++) {
    const a = (k * TAU) / spokes;
    const c = Math.cos(a);
    const s = Math.sin(a);
    path.moveTo(c * r * 0.25, s * r * 0.25);
    path.lineTo(c * rim, s * rim);
  }
  const hub = r * 0.22;
  path.moveTo(hub, 0);
  path.arc(0, 0, hub, 0, TAU);
  return path;
}

function buildRimPath(r: number): Path2D {
  const path = new Path2D();
  path.arc(0, 0, r - MOD * 1.6, 0, TAU);
  return path;
}
