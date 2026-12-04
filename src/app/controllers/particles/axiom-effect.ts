// Axiom, the plane of Law. Everything keeps to one strict tick a second: brass gears step forward only
// on the tick and hold, a pendulum keeps time, and motes advance one cell per tick at right angles. Over
// every four ticks, a ring of light pulses through a grid, then a rest, then the screen edges beat a cold
// blue heartbeat, then a rest. The cursor is replaced by a brass reticle that snaps to the grid.

const TAU = Math.PI * 2;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

// seconds between ticks
const BEAT = 1;
// how long each escapement step takes to ease forward and settle
const STEP_TIME = 0.32;
// background grid spacing, and the cursor's snap (half the grid)
const CELL = 30;
const SNAP = 15;
// gear tooth size: a gear's radius is teeth * MOD / 2, so meshing gears share a tooth size
const MOD = 4.3;
// size of the pendulum bob, its widest swing (radians), and its length as a share of the screen height.
// it hangs from the very top of the screen, so the navbar hides where the rod starts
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
  // turns per step relative to the first gear of its train
  ratio: number;
  phase: number;
}

interface Mote {
  cx: number;
  cy: number;
  px: number;
  py: number;
  dx: number;
  dy: number;
}

export class AxiomEffect {
  private w = 0;
  private h = 0;
  private top = 0;
  private pivotX = 0;
  private time = 0;
  private lastStep = -1;
  private gears: Gear[] = [];
  private motes: Mote[] = [];
  private sprites = new Map<string, HTMLCanvasElement>();

  private pointer: { x: number; y: number } | null = null;
  private reticle = { x: 0, y: 0, gx: NaN, gy: NaN, click: 9 };

  // top is where the grid starts (just under the navbar), so it lines up with the page
  reset(w: number, h: number, top: number): void {
    this.w = w;
    this.h = h;
    this.top = Math.ceil(top / CELL) * CELL;
    const below = h - this.top;

    // hang the pendulum far enough in from the left that its whole swing stays on screen (but never
    // past a third of the way across), and set the upper gears just to the left of its pivot
    const reach = Math.sin(SWING) * h * PENDULUM_LENGTH + BOB + 8;
    this.pivotX = Math.min(w * 0.33, Math.max(w * 0.18, reach));

    this.gears = [
      ...this.gearTrain(w * 0.86, h * 0.8, [[48, 0], [20, Math.PI * 1.08], [30, Math.PI * 0.95], [14, Math.PI * 1.25], [24, Math.PI * 1.05]]),
      ...this.gearTrain(this.pivotX - w * 0.04, this.top + below * 0.22, [[26, 0], [16, -0.2], [22, 0.35]])
    ];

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

  draw(ctx: CanvasRenderingContext2D, dt: number): void {
    this.time += dt;
    const steps = Math.floor(this.time / BEAT);
    const since = this.time - steps * BEAT;
    if (steps !== this.lastStep) {
      this.lastStep = steps;
      this.stepMotes();
    }
    // a four-tick cycle: the grid pulse on the first tick, a rest, the heartbeat on the third, a rest.
    // gears, hand, motes and pendulum still keep every tick.
    // the heartbeat is timed from its own tick, so its slow ebb carries on through the rest that follows
    const cycle = this.time % (BEAT * 4);
    const kick = cycle >= BEAT * 2 ? this.swell(cycle - BEAT * 2) : 0;

    ctx.save();
    this.drawGrid(ctx);
    this.drawPendulum(ctx);
    this.drawGears(ctx, steps, since, kick);
    this.drawMotes(ctx, since);
    this.drawHeartbeat(ctx, kick);
    ctx.restore();
  }

  // the cursor of Law: snaps to a lattice at half the grid spacing (so it also lands on every grid dot),
  // slides there in a blink, and clicks with a small blue ring whenever it lands on a dot
  drawCursor(ctx: CanvasRenderingContext2D, dt: number): void {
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

  // the grid of Law: on the first tick of every four, a ring of light ripples out from the center through
  // the dots, fading out over two ticks so it's gone before the heartbeat strikes
  private drawGrid(ctx: CanvasRenderingContext2D): void {
    const { w, h, top } = this;
    const ox = w * 0.5;
    const oy = top + (h - top) * 0.5;
    // an unhurried ring with a soft, wide edge
    const speed = Math.max(200, Math.hypot(w, h) * 0.23);
    const wave = (this.time % (BEAT * 4)) * speed;
    const reach = Math.max(0, 1 - wave / (speed * 2));

    for (let y = top; y < h; y += CELL) {
      for (let x = CELL / 2; x < w; x += CELL) {
        const near = Math.exp(-Math.pow((Math.hypot(x - ox, y - oy) - wave) / 45, 2)) * reach;
        ctx.globalAlpha = 0.1 + 0.6 * near;
        ctx.fillStyle = near > 0.2 ? LAW_BLUE : GRID_DOT;
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    // faint ruled lines every fourth cell
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = LAW_BLUE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = CELL / 2; x < w; x += CELL * 4) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, h);
    }
    for (let y = top; y < h; y += CELL * 4) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  // the one thing that never stops: a smooth swing, once per beat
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
      this.gearPath(ctx, g, ang);
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = BRASS;
      ctx.fill();
      ctx.globalAlpha = 0.42 + 0.15 * kick;
      ctx.strokeStyle = g.teeth >= 30 ? BRASS : COPPER;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // spokes, hub and rim
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      const spokes = g.teeth >= 30 ? 6 : 4;
      for (let k = 0; k < spokes; k++) {
        const a = ang + (k * TAU) / spokes;
        ctx.moveTo(g.x + Math.cos(a) * g.r * 0.25, g.y + Math.sin(a) * g.r * 0.25);
        ctx.lineTo(g.x + Math.cos(a) * (g.r - MOD * 1.6), g.y + Math.sin(a) * (g.r - MOD * 1.6));
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r * 0.22, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r - MOD * 1.6, 0, TAU);
      ctx.stroke();
    }

    // a clock face around the great gear, its hand stepping one mark per beat
    const big = this.gears[0];
    if (big) {
      const dialR = big.r + MOD * 5;
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = BRASS;
      ctx.beginPath();
      for (let k = 0; k < 60; k++) {
        const a = (k * TAU) / 60 - Math.PI / 2;
        const len = k % 5 ? 7 : 15;
        ctx.moveTo(big.x + Math.cos(a) * dialR, big.y + Math.sin(a) * dialR);
        ctx.lineTo(big.x + Math.cos(a) * (dialR + len), big.y + Math.sin(a) * (dialR + len));
      }
      ctx.stroke();
      const hand = (pos * TAU) / 60 - Math.PI / 2;
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = LAW_BLUE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(big.x, big.y);
      ctx.lineTo(big.x + Math.cos(hand) * (dialR + 11), big.y + Math.sin(hand) * (dialR + 11));
      ctx.stroke();
    }

    // the large gears glow warmly with the heartbeat
    if (kick > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = kick * 0.3;
      for (const g of this.gears) {
        if (g.teeth >= 30) {
          ctx.drawImage(this.sprite(GOLD_GLINT), g.x - g.r * 0.4, g.y - g.r * 0.4, g.r * 0.8, g.r * 0.8);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // motes glide one cell per beat, turning only at right angles and reversing at the edges
  private drawMotes(ctx: CanvasRenderingContext2D, since: number): void {
    const e = Math.min(1, since / STEP_TIME);
    const ease = 1 - Math.pow(1 - e, 3);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85;
    for (const m of this.motes) {
      const x = (m.px + (m.cx - m.px) * ease) * CELL + CELL / 2;
      const y = (m.py + (m.cy - m.py) * ease) * CELL + this.top;
      ctx.drawImage(this.sprite(LAW_BLUE), x - 11, y - 11, 22, 22);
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

  // the heartbeat of Law: the screen edges strike cold blue on the third tick of every four
  private drawHeartbeat(ctx: CanvasRenderingContext2D, kick: number): void {
    const { w, h } = this;
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.hypot(w, h) * 0.56);
    grad.addColorStop(0, 'rgba(60, 140, 220, 0)');
    grad.addColorStop(1, `rgba(60, 140, 220, ${0.12 + 0.12 * kick})`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // the heartbeat's shape: a calm swell that peaks about half a second in, then ebbs away slowly
  private swell(since: number): number {
    const PEAK = 0.45;
    const x = since / PEAK;
    return x * Math.exp(1 - x);
  }

  // an escapement: each beat the position eases forward one step with a small overshoot, then holds
  private escapement(steps: number, since: number): number {
    const e = Math.min(1, since / STEP_TIME);
    return steps + 1 + 2.2 * Math.pow(e - 1, 3) + 1.2 * Math.pow(e - 1, 2);
  }

  // a train of meshing gears: each sits against the last at the given angle, turning the other way at
  // the speed its tooth count dictates, offset half a tooth so the teeth interlock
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
        phase: prev ? Math.PI / teeth - (prev.phase * prev.teeth) / teeth : 0
      };
      train.push(gear);
      prev = gear;
    }
    return train;
  }

  private gearPath(ctx: CanvasRenderingContext2D, g: Gear, ang: number): void {
    const outer = g.r + MOD * 0.9;
    const inner = g.r - MOD * 0.9;
    const tooth = TAU / g.teeth;
    ctx.beginPath();
    for (let i = 0; i < g.teeth; i++) {
      const a = ang + i * tooth;
      const pts: [number, number][] = [
        [inner, a - tooth * 0.5],
        [inner, a - tooth * 0.25],
        [outer, a - tooth * 0.15],
        [outer, a + tooth * 0.15],
        [inner, a + tooth * 0.25]
      ];
      pts.forEach(([rad, theta], k) => {
        const px = g.x + Math.cos(theta) * rad;
        const py = g.y + Math.sin(theta) * rad;
        if (i === 0 && k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
    }
    ctx.closePath();
  }

  private sprite(color: string): HTMLCanvasElement {
    let s = this.sprites.get(color);
    if (!s) {
      s = document.createElement('canvas');
      s.width = s.height = 64;
      const g = s.getContext('2d');
      if (g) {
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.15, color);
        grad.addColorStop(0.45, `${color}55`);
        grad.addColorStop(1, `${color}00`);
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
      }
      this.sprites.set(color, s);
    }
    return s;
  }
}
