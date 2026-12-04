import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { AxiomEffect } from './axiom-effect';
import { PreparedGlyph, prepareSchoolGlyphs } from './school-glyphs';

// how long the old effect takes to fade out before a new theme's effect starts (matches the scss)
const THEME_FADE_MS = 350;
// free-floating particles shift by scrollY x depth x this, so they sit in the world behind the page
const PARALLAX = 0.1;
const SIGIL_DEPTH = 0.5;
const SNOW_GLOW = '#c8f0ff';
// Worldbreaker heat shimmer: the pool and vapor are redrawn in thin horizontal strips, each nudged
// sideways; PAD is drawn past both screen edges so a nudged strip never shows a gap
const SHIMMER_STRIP = 2;
// height of one repeat of the page-mirage noise, which scrolls upward forever (matches the svg)
const MIRAGE_TILE = 240;
const SHIMMER_PAD = 8;
// Worldbreaker oil-sheen colors, used for vapor, drip glints and splash rings
const OIL_SHEEN = ['#de3c50', '#23b95f', '#28a0d2', '#9137d7'];
const DRIP_GLINTS = ['#ff707c', '#7ee072', '#8fa8ff', '#c2a0ff'];

interface Drip {
  x: number;
  len: number;
  max: number;
  y: number;
  v: number;
  falling: boolean;
  grow: number;
  glint: string;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
  color: string;
}

interface Sigil {
  x: number;
  y: number;
  r: number;
  glyph: PreparedGlyph;
  age: number;
  life: number;
  rot: number;
  spin: number;
  sway: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  length: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
  front?: boolean;
  // 0..1, how near the particle is; nearer particles move more with scroll parallax
  depth?: number;
  // fireflies: seconds between flashes, and where in that cycle this one starts
  period?: number;
  flash?: number;
}

@Component({
  selector: 'app-particles',
  templateUrl: './particles.component.html',
  styleUrls: ['./particles.component.scss']
})
export class ParticlesComponent implements AfterViewInit {
  readonly theme = input('ice');
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  readonly frontCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('frontCanvas');
  readonly mirageOffsetRef = viewChild<ElementRef<SVGElement>>('mirageOffset');
  readonly cursorCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cursorCanvas');

  private destroyRef = inject(DestroyRef);
  private ctx: CanvasRenderingContext2D | null = null;
  private frontCtx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private particles: Particle[] = [];
  private width = 0;
  private height = 0;
  private lastTime = 0;
  private elapsed = 0;
  private sigils: Sigil[] = [];
  private nextSigilAt = 0;
  private glyphs: PreparedGlyph[] | null = null;
  private glowSprites = new Map<string, HTMLCanvasElement>();
  private scrollY = 0;
  private drips: Drip[] = [];
  private ripples: Ripple[] = [];
  private dripTop = 0;
  private dpr = 1;
  private oilLayer: HTMLCanvasElement | null = null;
  private slickTexture: HTMLCanvasElement | null = null;
  private themeTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  // Axiom swaps the mouse pointer for a snapping reticle; only with a real mouse, and not for reduced motion
  protected readonly lawCursor = !this.reducedMotion && (window.matchMedia?.('(pointer: fine)').matches ?? false);
  private axiom: AxiomEffect | null = null;
  private cursorCtx: CanvasRenderingContext2D | null = null;

  // the theme whose effect is on screen; lags the input while the old effect fades out
  readonly activeTheme = signal('');
  readonly fading = signal(false);

  constructor() {
    effect(() => {
      const next = this.theme();
      untracked(() => this.changeTheme(next));
    });

    effect(() => {
      const current = this.activeTheme();
      const frontCanvas = this.frontCanvasRef()?.nativeElement;
      this.frontCtx = frontCanvas ? frontCanvas.getContext('2d') : null;
      const cursorCanvas = this.cursorCanvasRef()?.nativeElement;
      this.cursorCtx = cursorCanvas ? cursorCanvas.getContext('2d') : null;
      // hide the real pointer while Axiom's reticle stands in for it
      document.documentElement.classList.toggle('law-cursor', !!this.cursorCtx);
      if (this.ctx) {
        this.resize();
        this.initParticles(current);
      }
    });

    this.destroyRef.onDestroy(() => {
      document.documentElement.classList.remove('law-cursor');
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.themeTimer !== null) {
        clearTimeout(this.themeTimer);
      }
    });
  }

  // fade the current effect out, then swap in the new theme's effect (which fades back in via css)
  private changeTheme(next: string): void {
    if (this.themeTimer !== null) {
      clearTimeout(this.themeTimer);
      this.themeTimer = null;
    }
    const current = this.activeTheme();
    if (!current || !this.ctx || this.reducedMotion || next === current) {
      this.activeTheme.set(next);
      this.fading.set(false);
      return;
    }
    this.fading.set(true);
    this.themeTimer = setTimeout(() => {
      this.themeTimer = null;
      this.activeTheme.set(next);
      this.fading.set(false);
    }, THEME_FADE_MS);
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) {
      return;
    }
    this.ctx = canvas.getContext('2d');
    const frontCanvas = this.frontCanvasRef()?.nativeElement;
    this.frontCtx = frontCanvas ? frontCanvas.getContext('2d') : null;
    this.resize();
    this.initParticles(this.activeTheme());
    this.startLoop();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.resize();
    this.initParticles(this.activeTheme());
  }

  // Axiom's reticle follows the mouse (touch and pen keep their own behavior)
  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'mouse') {
      this.axiom?.pointerMove(event.clientX, event.clientY);
    }
  }

  @HostListener('document:mouseleave')
  onPointerLeave(): void {
    this.axiom?.pointerLeave();
  }

  private resize(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas || !this.ctx) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    canvas.width = Math.floor(this.width * dpr);
    canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const frontCanvas = this.frontCanvasRef()?.nativeElement;
    if (frontCanvas && this.frontCtx) {
      frontCanvas.width = canvas.width;
      frontCanvas.height = canvas.height;
      this.frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const cursorCanvas = this.cursorCanvasRef()?.nativeElement;
    if (cursorCanvas && this.cursorCtx) {
      cursorCanvas.width = canvas.width;
      cursorCanvas.height = canvas.height;
      this.cursorCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private initParticles(theme: string): void {
    const w = this.width || window.innerWidth;
    const h = this.height || window.innerHeight;
    const isMobile = w < 768;
    const count = isMobile ? 65 : 130;
    const list: Particle[] = [];

    if (theme === 'ice') {
      //snowflakes
      for (let i = 0; i < count; i++) {
        const depth = 0.35 + Math.random() * 0.65;
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 16,
          vy: (26 + Math.random() * 44) * depth,
          size: (1.2 + Math.random() * 2.8) * depth,
          length: 0,
          alpha: 0.3 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 1.1,
          color: '#ffffff',
          depth
        });
      }
    } else if (theme === 'greek') {
      // 'foam' bubbles that ride waves and dissolve
      const foamCount = isMobile ? 55 : 110;
      for (let i = 0; i < foamCount; i++) {
        list.push({
          x: Math.random() * w,
          y: h - Math.random() * 55,
          vx: (Math.random() - 0.5) * 18,
          vy: 0,
          size: 1.4 + Math.random() * 3.8,
          length: Math.floor(Math.random() * 3), // wave layer index (0..2)
          alpha: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          speed: 0.7 + Math.random() * 1.1,
          color: '#ffffff'
        });
      }
    } else if (theme === 'rainbow') {
      const neonCount = isMobile ? 55 : 110;
      // mostly cyan/magenta/violet with occasional green and yellow accents
      const neonPalette = ['#00f7ff', '#00f7ff', '#ff00dd', '#ff00dd', '#bb00ff', '#bb00ff', '#7dff9e', '#ffe600'];
      for (let i = 0; i < neonCount; i++) {
        const down = Math.random() > 0.5;
        const length = 90 + Math.random() * 200;
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 0,
          vy: (down ? 1 : -1) * (180 + Math.random() * 280),
          size: 1.5 + Math.random() * 1.4,
          length,
          alpha: 0.4 + Math.random() * 0.5,
          // cutoff y where this stream fades out (some stop mid-screen like data packets)
          phase: down ? h * (0.35 + Math.random() * 0.75) : h * (-0.1 + Math.random() * 0.75),
          speed: 0.8 + Math.random(),
          color: neonPalette[Math.floor(Math.random() * neonPalette.length)],
          front: Math.random() < 0.15,
          depth: 0.4 + Math.random() * 0.6
        });
      }
    } else if (theme === 'end') {
      // a few embers (length = 0) and vapor wisps rising off the oil like a gasoline mirage (length = 2)
      const vaporCount = isMobile ? 10 : 20;
      for (let i = 0; i < vaporCount; i++) {
        list.push({
          x: Math.random() * w,
          y: h - 40 - Math.random() * h * 0.28,
          vx: (Math.random() - 0.5) * 6,
          vy: -(10 + Math.random() * 14),
          size: 0,
          length: 2,
          alpha: 0.05 + Math.random() * 0.05,
          phase: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 0.6,
          color: OIL_SHEEN[Math.floor(Math.random() * OIL_SHEEN.length)]
        });
      }

      // oil gathers along the bottom of the navbar and drips into the pool
      this.dripTop = Math.max(0, document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0);
      const dripCount = Math.max(2, Math.min(5, Math.round(w / 350)));
      this.drips = Array.from({ length: dripCount }, () => this.newDrip(w, true));
      this.ripples = [];

      const emberCount = isMobile ? 6 : 12;
      for (let i = 0; i < emberCount; i++) {
        const isGreen = Math.random() < 0.28;
        list.push({
          x: Math.random() * w,
          y: h - Math.random() * (h * 0.35),
          vx: (Math.random() - 0.5) * 18,
          vy: -(14 + Math.random() * 32),
          size: 1.5 + Math.random() * 2.8,
          length: 0,
          alpha: 0.25 + Math.random() * 0.6,
          phase: Math.random() * Math.PI * 2,
          speed: 0.9 + Math.random() * 1.4,
          color: isGreen ? '#39c25b' : '#f8505b'
        });
      }
    } else if (theme === 'forest') {
      // fireflies (length = 0) + drifting petals (length = 1)
      // fireflies blink in three loose groups, each with its own rhythm
      const fireflyCount = isMobile ? 25 : 50;
      const groupPeriods = [3.2, 4.1, 5.3];
      for (let i = 0; i < fireflyCount; i++) {
        const colors = ['#e1e389', '#a9f59e', '#ffe999', '#bceca6'];
        const group = i % groupPeriods.length;
        list.push({
          period: groupPeriods[group] * (0.95 + Math.random() * 0.1),
          flash: group * 1.1 + Math.random() * 0.9,
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 16,
          vy: (Math.random() - 0.5) * 12,
          size: 1.3 + Math.random() * 1.9,
          length: 0,
          alpha: 0.35 + Math.random() * 0.6,
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 1.3,
          color: colors[Math.floor(Math.random() * colors.length)],
          depth: 0.3 + Math.random() * 0.7
        });
      }
      const petalCount = isMobile ? 12 : 25;
      for (let i = 0; i < petalCount; i++) {
        const petalColors = ['#ff91ca', '#f7b2d9', '#ec92e1', '#ffd6eb'];
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 8 + Math.random() * 14,
          vy: 14 + Math.random() * 20,
          size: 3.6 + Math.random() * 3.2,
          length: 2,
          alpha: 0.35 + Math.random() * 0.4,
          phase: Math.random() * Math.PI * 2,
          speed: 0.7 + Math.random() * 1.0,
          color: petalColors[Math.floor(Math.random() * petalColors.length)],
          depth: 0.8 + Math.random() * 0.2
        });
      }
    } else if (theme === 'axiom') {
      // the grid starts just under the navbar so it lines up with the page
      const top = document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0;
      this.axiom ??= new AxiomEffect();
      this.axiom.reset(w, h, Math.max(0, top));
    } else if (theme === 'stars') {
      // drifting stars; only 'close' stars (on the z-axis) make constellations
      const starCount = isMobile ? 45 : 90;
      for (let i = 0; i < starCount; i++) {
        const depth = 0.3 + Math.random() * 0.7;
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 3 * depth,
          vy: 0,
          size: 0.5 + 0.8 * depth,
          length: depth,
          alpha: 0.25 + 0.6 * depth,
          phase: Math.random() * Math.PI * 2,
          speed: 0.5 + Math.random() * 1.5,
          color: '#dfe4ff',
          depth
        });
      }
      this.glyphs ??= prepareSchoolGlyphs();
      this.sigils = [];
      this.nextSigilAt = this.elapsed + 1.5;
    } else if (theme === 'royal') {
      // hearth embers & drifting ash
      const moteCount = isMobile ? 35 : 70;
      for (let i = 0; i < moteCount; i++) {
        const isAsh = Math.random() < 0.35;
        const emberColors = ['#ff9436', '#e85d24', '#ffb84d', '#c93b1a'];
        list.push({
          x: Math.random() * w,
          y: h - Math.random() * (h * 0.65),
          vx: (Math.random() - 0.5) * 14,
          vy: isAsh ? -(10 + Math.random() * 18) : -(20 + Math.random() * 34),
          size: isAsh ? 1.0 + Math.random() * 1.6 : 1.2 + Math.random() * 2.0,
          length: isAsh ? 0 : 1,
          alpha: isAsh ? 0.18 + Math.random() * 0.25 : 0.35 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2,
          speed: 0.7 + Math.random() * 1.3,
          color: isAsh ? '#a89f96' : emberColors[Math.floor(Math.random() * emberColors.length)]
        });
      }
    }

    this.particles = list;
  }

  private startLoop(): void {
    const reducedMotion = this.reducedMotion;
    this.lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      if (!document.hidden) {
        this.elapsed += reducedMotion ? dt * 0.2 : dt;
        this.renderFrame(reducedMotion ? dt * 0.2 : dt);
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(dt: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);
    // parallax off for reduced motion
    this.scrollY = this.reducedMotion ? 0 : window.scrollY;

    const theme = this.activeTheme();
    if (theme === 'ice') {
      this.drawIce(ctx, w, h, dt);
    } else if (theme === 'greek') {
      this.drawGreek(ctx, w, h, dt);
    } else if (theme === 'rainbow') {
      this.drawRainbow(ctx, w, h, dt);
    } else if (theme === 'end') {
      this.drawEnd(ctx, w, h, dt);
    } else if (theme === 'forest') {
      this.drawForest(ctx, w, h, dt);
    } else if (theme === 'royal') {
      this.drawRoyal(ctx, w, h, dt);
    } else if (theme === 'stars') {
      this.drawStars(ctx, w, h, dt);
    } else if (theme === 'axiom' && this.axiom) {
      this.axiom.draw(ctx, dt);
      if (this.cursorCtx) {
        this.axiom.drawCursor(this.cursorCtx, dt);
      }
    }
  }

  private drawIce(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    ctx.save();

    for (const p of this.particles) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 18) * dt;

      if (p.y > h + 10) {
        p.y = -10;
        p.x = Math.random() * w;
      }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      this.drawGlow(ctx, p.x, this.parallaxY(p.y, p.depth, h), p.size * 1.2, SNOW_GLOW, p.alpha);
    }
    ctx.restore();
  }

  private drawGreek(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    ctx.save();

    const waveY = (x: number, layer: number): number => {
      // Surge forward onto shore and gently recede
      const surge = Math.sin(this.elapsed * (0.55 + layer * 0.12) + layer * 1.9) * (14 + layer * 4);
      const baseY = h - (22 + layer * 16) - surge;
      const ripple =
        Math.sin(x * (0.0045 + layer * 0.0012) + this.elapsed * (1.1 - layer * 0.18) + layer * 2) * (6 + layer * 2) +
        Math.cos(x * 0.011 - this.elapsed * 0.85 + layer) * 3;
      return baseY + ripple;
    };

    // 3 waves back-to-front with 'foamy' bubbles in each one
    for (let layer = 2; layer >= 0; layer--) {
      const points: { x: number; y: number }[] = [];
      for (let x = 0; x <= w + 20; x += 20) {
        points.push({ x, y: waveY(x, layer) });
      }

      // Traslucent water body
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

      // 'foamy' bubbles along the crest of each wave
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

    // Trailing foam just behind each wave crest
    for (const p of this.particles) {
      p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 8) * dt;
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      const crestY = waveY(p.x, p.length);
      const offsetBehind = 4 + ((Math.sin(this.elapsed * p.speed + p.phase) + 1) * 0.5) * 20;
      const y = crestY + offsetBehind;
      const shimmer = 0.4 + 0.6 * Math.abs(Math.sin(this.elapsed * p.speed + p.phase));

      ctx.globalAlpha = p.alpha * shimmer;
      ctx.fillStyle = 'rgba(255, 253, 248, 0.9)';
      ctx.beginPath();
      ctx.arc(p.x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawRainbow(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    const front = this.frontCtx;
    if (front) {
      front.clearRect(0, 0, w, h);
      front.save();
      front.lineCap = 'round';
      front.globalCompositeOperation = 'lighter';
    }
    ctx.save();
    ctx.lineCap = 'round';
    // neon adds up where streaks cross, like real light
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.particles) {
      p.y += p.vy * dt;
      const down = p.vy > 0;
      const head = down ? p.y + p.length : p.y;
      const tail = down ? p.y : p.y + p.length;
      const remaining = down ? p.phase - head : head - p.phase;

      // fade out smoothly as the streak reaches its mid-screen (or off-screen) cutoff, then respawn
      if (remaining < -p.length * 0.35 || (down && p.y > h) || (!down && p.y + p.length < 0)) {
        const nextDown = Math.random() > 0.5;
        p.vy = (nextDown ? 1 : -1) * Math.abs(p.vy);
        p.x = Math.random() * w;
        p.y = nextDown ? -p.length : h;
        p.phase = nextDown ? h * (0.35 + Math.random() * 0.75) : h * (-0.1 + Math.random() * 0.75);
        p.front = Math.random() < 0.15;
        continue;
      }

      const fade = remaining < p.length ? Math.max(0, (remaining + p.length * 0.35) / (p.length * 1.35)) : 1;
      const target = p.front && front ? front : ctx;
      const shift = this.parallaxY(p.y, p.depth, h, p.length + 20) - p.y;
      const drawTail = tail + shift;
      const drawHead = head + shift;

      // trailing fade from tail toward a bright hot-white leading tip in the direction of travel
      const grad = target.createLinearGradient(p.x, drawTail, p.x, drawHead);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.75, p.color);
      grad.addColorStop(0.95, p.color);
      grad.addColorStop(1, '#ffffff');
      target.strokeStyle = grad;
      target.beginPath();
      target.moveTo(p.x, drawTail);
      target.lineTo(p.x, drawHead);

      // keep the few foreground streaks slightly translucent so card text stays easy to read
      const alpha = p.alpha * fade * (p.front ? 0.65 : 1);
      // a wide faint pass under the core stands in for a blur glow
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

  private drawEnd(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    ctx.save();
    this.animateMirage();

    // the pool and its vapor are drawn to a side layer, then copied back in wavering strips
    const shimmerTop = Math.max(0, h - h * 0.3 - 110);
    const shimmerLayer = this.reducedMotion ? null : this.oilLayerContext(w, h);
    if (shimmerLayer) {
      shimmerLayer.clearRect(-SHIMMER_PAD, shimmerTop, w + SHIMMER_PAD * 2, h - shimmerTop);
    }
    const pool = shimmerLayer ?? ctx;
    const left = shimmerLayer ? -SHIMMER_PAD : 0;
    const right = shimmerLayer ? w + SHIMMER_PAD : w;

    const slickY = (x: number, layer: number): number => {
      const baseY = h - 34 - layer * 18;
      return (
        baseY +
        Math.sin(x * (0.0028 + layer * 0.001) + this.elapsed * (0.35 + layer * 0.1) + layer * 1.7) * (9 + layer * 3) +
        Math.cos(x * 0.0065 - this.elapsed * 0.28 + layer) * 5
      );
    };

    const surfacePath = (layer: number): void => {
      pool.beginPath();
      pool.moveTo(left, h);
      for (let x = left; x <= right + 24; x += 24) {
        pool.lineTo(x, slickY(x, layer));
      }
      pool.lineTo(right, h);
      pool.closePath();
    };

    // dark oil pooling along the bottom, nearly black
    for (let layer = 2; layer >= 0; layer--) {
      surfacePath(layer);
      const oilGrad = pool.createLinearGradient(0, h - 105, 0, h);
      if (layer === 2) {
        oilGrad.addColorStop(0, 'rgba(12, 10, 14, 0.35)');
        oilGrad.addColorStop(1, 'rgba(5, 4, 7, 0.72)');
      } else if (layer === 1) {
        oilGrad.addColorStop(0, 'rgba(16, 12, 18, 0.55)');
        oilGrad.addColorStop(1, 'rgba(6, 5, 8, 0.85)');
      } else {
        oilGrad.addColorStop(0, 'rgba(10, 8, 12, 0.75)');
        oilGrad.addColorStop(1, 'rgba(4, 3, 5, 0.92)');
      }
      pool.fillStyle = oilGrad;
      pool.fill();

      // each wave carries its own thin-film sheen, which the next wave's dark oil partly covers
      pool.save();
      surfacePath(layer);
      pool.clip();
      this.drawOilSheen(pool, w, h, layer);
      pool.restore();
    }

    // a faint wet highlight along each surface edge
    pool.lineWidth = 1;
    for (let layer = 2; layer >= 0; layer--) {
      pool.beginPath();
      for (let x = left; x <= right + 24; x += 24) {
        const y = slickY(x, layer);
        if (x === left) pool.moveTo(x, y);
        else pool.lineTo(x, y);
      }
      pool.strokeStyle = `rgba(225, 215, 240, ${0.1 + layer * 0.03})`;
      pool.stroke();
    }

    this.drawOilVapor(pool, w, h, dt);
    if (shimmerLayer) {
      this.blitShimmer(ctx, w, h, shimmerTop);
    }
    this.drawOilDrips(ctx, w, dt, x => slickY(x, 0) + 4);

    // a few red and green embers drifting up, adding up where they overlap
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (p.length === 2) continue;
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 14) * dt;

      const distFromBottom = h - p.y;
      const maxHeight = h * 0.42;
      const fade = Math.max(0, 1 - distFromBottom / maxHeight);

      if (distFromBottom > maxHeight) {
        p.y = h + Math.random() * 15;
        p.x = Math.random() * w;
      }

      this.drawGlow(ctx, p.x, p.y, p.size, p.color, p.alpha * fade);
    }

    ctx.restore();
  }

  // Oil-slick iridescence. 
  // A tileable texture is built; each wave of the pool shows a different slice
  // drifting its own way at its own pace, so the waves don't all shimmer in step.
  private drawOilSheen(ctx: CanvasRenderingContext2D, w: number, h: number, layer: number): void {
    // per wave (0 = front): drift speed in px/s, strength, which third of the texture to show
    const SHEEN_WAVES = [
      { speed: 3.5, alpha: 0.2, slice: 2 },
      { speed: -2.5, alpha: 0.3, slice: 1 },
      { speed: 8, alpha: 0.35, slice: 0 }
    ];
    const wave = SHEEN_WAVES[layer];
    const tex = (this.slickTexture ??= this.buildSlickTexture());
    const sliceH = tex.height / SHEEN_WAVES.length;
    const height = 50 + layer * 16;
    const top = h - height;
    // stretched wide, like a puddle seen at a low angle
    const tileW = tex.width * 2.2;
    const shift = (((this.elapsed * wave.speed + layer * 0.37 * tileW) % tileW) + tileW) % tileW;

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = wave.alpha;
    for (let x = -shift - SHIMMER_PAD; x < w + SHIMMER_PAD; x += tileW) {
      ctx.drawImage(tex, 0, wave.slice * sliceH, tex.width, sliceH, x, top, tileW, height);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // Builds the slick: swirled, domain-warped bands mapped through thin-film interference colors
  // (bronze, crimson, deep blue, teal, gold-green), shown only in scattered patches so most of the oil
  // stays black. Wraps seamlessly left to right so it can scroll forever.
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
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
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
        const X = (x / W) * Math.PI * 2;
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

  // copies the canvas back from the side layer in thin strips, nudged sideways by two
  // sine waves that travel upward (at different speeds) so the haze rises
  // the wobble is strongest low down, right over the oil, like heat off a hot surface
  private blitShimmer(ctx: CanvasRenderingContext2D, w: number, h: number, top: number): void {
    const src = this.oilLayer;
    if (!src) {
      return;
    }
    const dpr = this.dpr;
    const regionH = h - top;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (let y = 0; y < regionH; y += SHIMMER_STRIP) {
      const nearness = y / regionH;
      const amp = 0.6 + 2.6 * nearness * nearness;
      const sy = top + y;
      // rising about 25 and 35 px/s
      const offset = Math.sin(sy * 0.06 + this.elapsed * 1.5) * amp + Math.sin(sy * 0.023 + this.elapsed * 0.8) * amp * 0.6;
      const strip = Math.min(SHIMMER_STRIP, regionH - y);
      ctx.drawImage(src, 0, sy * dpr, src.width, strip * dpr, offset - SHIMMER_PAD, sy, w + SHIMMER_PAD * 2, strip);
    }
    ctx.restore();
  }

  // a side canvas the size of the screen (plus padding left and right) for the shimmering pool
  private oilLayerContext(w: number, h: number): CanvasRenderingContext2D | null {
    const width = Math.floor((w + SHIMMER_PAD * 2) * this.dpr);
    const height = Math.floor(h * this.dpr);
    this.oilLayer ??= document.createElement('canvas');
    if (this.oilLayer.width !== width || this.oilLayer.height !== height) {
      this.oilLayer.width = width;
      this.oilLayer.height = height;
    }
    const ctx = this.oilLayer.getContext('2d');
    ctx?.setTransform(this.dpr, 0, 0, this.dpr, SHIMMER_PAD * this.dpr, 0);
    return ctx;
  }

  // scrolls the page-mirage noise steadily upward; it repeats every MIRAGE_TILE px, so it loops seamlessly
  private animateMirage(): void {
    const offset = this.mirageOffsetRef()?.nativeElement;
    if (!offset) {
      return;
    }
    const RISE_SPEED = 50;
    offset.setAttribute('dy', (-((this.elapsed * RISE_SPEED) % MIRAGE_TILE)).toFixed(2));
  }

  // vapor coming off the oil like the mirage over spilled gasoline: soft sheen-tinted wisps that swell and
  // fade as they rise, and a few faint shimmer lines wavering just above the surface
  private drawOilVapor(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    const surface = h - 40;
    const maxRise = h * 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.particles) {
      if (p.length !== 2) continue;
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 10) * dt;
      const rise = Math.min(1, Math.max(0, (surface - p.y) / maxRise));
      if (rise >= 1) {
        p.y = surface - Math.random() * 10;
        p.x = Math.random() * w;
        continue;
      }
      const size = 14 + rise * 46;
      ctx.globalAlpha = p.alpha * Math.sin(rise * Math.PI);
      ctx.drawImage(this.glowSprite(p.color, true), p.x - size / 2, p.y - size * 0.9, size, size * 1.8);
    }

    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      const cycle = (this.elapsed * 0.15 + k / 3) % 1;
      const y = surface - 10 - cycle * h * 0.18;
      ctx.globalAlpha = 0.06 * Math.sin(cycle * Math.PI);
      ctx.strokeStyle = '#dcd2ff';
      ctx.beginPath();
      for (let x = 0; x <= w + 16; x += 16) {
        const wy = y + Math.sin(x * 0.03 + this.elapsed * 2 + k) * 2;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // oil beads along the bottom of the navbar, swells, drops, and lands in the pool with a faint ring
  private drawOilDrips(ctx: CanvasRenderingContext2D, w: number, dt: number, floorY: (x: number) => number): void {
    const top = this.dripTop;
    ctx.save();

    // the thin film of oil the drips hang from
    const film = ctx.createLinearGradient(0, 0, w, 0);
    OIL_SHEEN.forEach((c, i) => film.addColorStop(i / (OIL_SHEEN.length - 1), c));
    ctx.globalAlpha = 0.3 + 0.1 * Math.sin(this.elapsed * 0.7);
    ctx.fillStyle = film;
    ctx.fillRect(0, top, w, 1);

    // splashdowns: small, faint rings that spread across the pool surface
    const RIPPLE_LIFE = 1;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 0.8;
    this.ripples = this.ripples.filter(r => (r.age += dt) < RIPPLE_LIFE);
    for (const r of this.ripples) {
      const a = r.age / RIPPLE_LIFE;
      ctx.globalAlpha = (1 - a) * 0.35;
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, 3 + a * 22, 1 + a * 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.drips.length; i++) {
      const d = this.drips[i];
      if (!d.falling) {
        d.len = Math.min(d.max, d.len + dt * d.grow * 4);
        if (d.len >= d.max) {
          d.falling = true;
          d.y = top + d.len;
        }
      } else {
        d.v += 700 * dt;
        d.y += d.v * dt;
        const floor = floorY(d.x);
        if (d.y >= floor) {
          this.ripples.push({ x: d.x, y: floor + 2, age: 0, color: d.glint });
          this.drips[i] = this.newDrip(w, false);
          continue;
        }
      }

      const bulbY = d.falling ? d.y : top + d.len;
      const bulbR = d.falling ? 3.4 : 2.6 + d.len * 0.22;

      // the drop's outline in a faint sheen color, so a black drop still reads on the dark page
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#141018';
      ctx.strokeStyle = '#141018';
      ctx.beginPath();
      if (!d.falling) {
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.moveTo(d.x, top);
        ctx.lineTo(d.x, bulbY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(d.x, bulbY, bulbR, 0, Math.PI * 2);
      } else {
        ctx.ellipse(d.x, d.y, bulbR, bulbR + Math.min(d.v * 0.012, 10), 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = d.glint;
      ctx.lineWidth = 1;
      ctx.stroke();

      // an oily glint on the bulb
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = d.glint;
      ctx.beginPath();
      ctx.arc(d.x - bulbR * 0.35, bulbY - bulbR * 0.35, Math.max(1, bulbR * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private newDrip(w: number, midway: boolean): Drip {
    const max = 8 + Math.random() * 8;
    return {
      x: 20 + Math.random() * Math.max(1, w - 40),
      len: midway ? Math.random() * max : 0,
      max,
      y: 0,
      v: 0,
      falling: false,
      grow: 0.6 + Math.random(),
      glint: DRIP_GLINTS[Math.floor(Math.random() * DRIP_GLINTS.length)]
    };
  }

  private drawForest(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    ctx.save();

    for (const p of this.particles) {
      if (p.length === 0) {
        // fireflies wandering around
        p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 14) * dt;
        p.y += (p.vy + Math.cos(this.elapsed * p.speed * 0.8 + p.phase) * 10) * dt;

        if (p.x < -12) p.x = w + 12;
        if (p.x > w + 12) p.x = -12;
        if (p.y < -12) p.y = h + 12;
        if (p.y > h + 12) p.y = -12;

        // a real blink: a quick bright flash, then dark (just a faint ember) until the next one
        const FLASH_SECONDS = 0.4;
        const period = p.period ?? 4;
        const t = (((this.elapsed + (p.flash ?? 0)) % period) + period) % period;
        const flash = t < FLASH_SECONDS ? Math.sin((t / FLASH_SECONDS) * Math.PI) : 0;
        const brightness = 0.12 + 0.88 * flash;
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(ctx, p.x, this.parallaxY(p.y, p.depth, h), p.size * (1.1 + 0.4 * flash), p.color, p.alpha * brightness);
        ctx.globalCompositeOperation = 'source-over';
      } else {
        // pink petals drifting down
        p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 18) * dt;
        p.y += p.vy * dt;

        if (p.y > h + 12) {
          p.y = -12;
          p.x = Math.random() * w;
        }
        if (p.x > w + 12) p.x = -12;

        const angle = this.elapsed * p.speed + p.phase;
        ctx.save();
        ctx.translate(p.x, this.parallaxY(p.y, p.depth, h));
        ctx.rotate(angle);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawRoyal(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    ctx.save();

    // torchlightglow along the bottom edge
    const hearth = ctx.createLinearGradient(0, h - 120, 0, h);
    const flicker = 0.09 + Math.sin(this.elapsed * 2.3) * 0.02 + Math.cos(this.elapsed * 3.7) * 0.015;
    hearth.addColorStop(0, 'rgba(214, 110, 30, 0)');
    hearth.addColorStop(1, `rgba(214, 110, 30, ${flicker})`);
    ctx.fillStyle = hearth;
    ctx.fillRect(0, h - 120, w, 120);

    // Rising embers and ash
    for (const p of this.particles) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.elapsed * p.speed + p.phase) * 14) * dt;

      const distFromBottom = h - p.y;
      const maxHeight = h * 0.7;
      const fade = Math.max(0, 1 - distFromBottom / maxHeight);

      if (distFromBottom > maxHeight) {
        p.y = h + Math.random() * 12;
        p.x = Math.random() * w;
      }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;

      if (p.length === 1) {
        // glowing embers add up where they overlap
        const emberFlicker = 0.55 + 0.45 * Math.sin(this.elapsed * p.speed * 3 + p.phase);
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(ctx, p.x, p.y, p.size, p.color, p.alpha * fade * emberFlicker);
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = p.alpha * fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawStars(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    const STAR_LINK_DISTANCE = 90;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // stars drawn where parallax puts them; constellations link those on-screen positions
    const stars = this.particles.map(p => ({ p, x: p.x, y: this.parallaxY(p.y, p.depth, h) }));
    for (const s of stars) {
      const p = s.p;
      p.x += p.vx * dt;
      if (p.x > w + 4) p.x = -4;
      s.x = p.x;
      const twinkle = 0.6 + 0.4 * Math.sin(this.elapsed * p.speed + p.phase);
      this.drawGlow(ctx, s.x, s.y, p.size, p.color, p.alpha * twinkle);
    }

    // constellations: nearby bright stars link up, and the links come and go in slow waves across the sky
    ctx.strokeStyle = '#e9c46a';
    ctx.lineWidth = 0.7;
    const bright = stars.filter(s => s.p.length > 0.55);
    for (let i = 0; i < bright.length; i++) {
      const a = bright[i];
      for (let j = i + 1; j < bright.length; j++) {
        const b = bright[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > STAR_LINK_DISTANCE) continue;
        const wave = Math.sin(this.elapsed * 0.25 + (a.x + b.x) * 0.006 + (a.y + b.y) * 0.004);
        const alpha = (1 - dist / STAR_LINK_DISTANCE) * 0.5 * Math.max(0, wave);
        if (alpha < 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    this.updateSigils(w, h, dt);
    for (const s of this.sigils) {
      this.drawSigil(ctx, s);
    }

    ctx.restore();
  }

  private updateSigils(w: number, h: number, dt: number): void {
    const MAX_SIGILS = 3;

    for (const s of this.sigils) {
      s.age += dt;
      s.rot += s.spin * dt;
    }
    this.sigils = this.sigils.filter(s => s.age < s.life);

    if (this.sigils.length < MAX_SIGILS && this.elapsed >= this.nextSigilAt) {
      const sigil = this.spawnSigil(w, h);
      if (sigil) {
        this.sigils.push(sigil);
      }
      this.nextSigilAt = this.elapsed + 4 + Math.random() * 4;
    }
  }

  private spawnSigil(w: number, h: number): Sigil | null {
    const glyphs = this.glyphs;
    if (!glyphs?.length) {
      return null;
    }
    // never show the same school twice at once
    const active = new Set(this.sigils.map(s => s.glyph));
    const free = glyphs.filter(g => !active.has(g));
    const glyph = free[Math.floor(Math.random() * free.length)] ?? glyphs[0];

    const r = w < 768 ? 24 + Math.random() * 10 : 32 + Math.random() * 16;
    const top = 70 + r;
    const bottom = Math.max(top + 1, h - r - 16);
    // sigils live in scrolled-world coordinates so they drift with parallax after appearing on screen
    const scrollOffset = this.scrollY * SIGIL_DEPTH * PARALLAX;

    // a few tries to find a spot clear of the other sigils
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = r + 16 + Math.random() * Math.max(1, w - 2 * r - 32);
      const y = top + Math.random() * (bottom - top) + scrollOffset;
      const clear = this.sigils.every(s => Math.hypot(s.x - x, s.y - y) > (s.r + r) * 1.5);
      if (clear) {
        return {
          x,
          y,
          r,
          glyph,
          age: 0,
          life: 10 + Math.random() * 3,
          rot: Math.random() * Math.PI * 2,
          spin: (0.1 + Math.random() * 0.15) * (Math.random() < 0.5 ? 1 : -1),
          sway: Math.random() * Math.PI * 2
        };
      }
    }
    return null;
  }

  private drawSigil(ctx: CanvasRenderingContext2D, s: Sigil): void {
    const SIGIL_RING_DRAW = 2.4;
    const SIGIL_GLYPH_START = 1.4;
    const SIGIL_GLYPH_REVEAL = 1.6;
    const SIGIL_FADE = 2;

    const { school, path, cx, cy, unit } = s.glyph;
    const dark = !!school.glow;
    const glow = school.glow ?? school.color;
    const fade = Math.min(1, s.age / SIGIL_FADE, (s.life - s.age) / SIGIL_FADE) * 0.85;
    const ring = Math.min(1, s.age / SIGIL_RING_DRAW);
    const reveal = Math.max(0, Math.min(1, (s.age - SIGIL_GLYPH_START) / SIGIL_GLYPH_REVEAL));
    const pulse = Math.sin(this.elapsed * 1.2 + s.sway);
    const r = s.r;
    const sy = s.y - this.scrollY * SIGIL_DEPTH * PARALLAX;

    ctx.save();
    ctx.translate(s.x, sy);

    // soft halo behind the whole sigil
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * (dark ? 0.22 : 0.35);
    ctx.drawImage(this.glowSprite(glow, true), -r * 1.7, -r * 1.7, r * 3.4, r * 3.4);

    // rings and tick marks draw themselves in as the sigil appears
    ctx.rotate(s.rot);
    if (dark) {
      // a black ring vanishes under additive blending, so draw it normally with a light glow
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowColor = glow;
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.6;
    } else {
      ctx.lineWidth = 1.1;
    }
    ctx.strokeStyle = school.color;
    ctx.globalAlpha = fade;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2 * ring);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, -Math.PI * 2 * ring, true);
    ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < 24 && k / 24 <= ring; k++) {
      const a = (k * Math.PI * 2) / 24;
      const outer = k % 3 ? 0.9 : 0.97;
      ctx.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
      ctx.lineTo(Math.cos(a) * r * outer, Math.sin(a) * r * outer);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // the school glyph stays upright with a gentle sway, revealed outward from the center
    ctx.rotate(-s.rot + Math.sin(this.elapsed * 0.6 + s.sway) * 0.07);
    if (reveal > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84 * reveal + 0.01, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = fade * (dark ? 1 : 0.7 + 0.3 * pulse);
      if (dark) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowColor = glow;
        ctx.shadowBlur = 7 + 3 * pulse;
      }
      const scale = r * 0.58 * unit;
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = school.color;
      ctx.fill(path);
      if (dark) {
        // second pass doubles up the glow so the black glyph stands out against the night sky
        ctx.fill(path);
      }
      ctx.restore();
    }
    ctx.restore();

    // a single spark orbiting the outer ring
    const orbit = this.elapsed * 1.4 + s.sway;
    ctx.globalCompositeOperation = 'lighter';
    this.drawGlow(ctx, s.x + Math.cos(orbit) * r * 1.06, sy + Math.sin(orbit) * r * 1.06, 1.4, glow, fade);
  }

  // where a particle shows on screen once scroll parallax is applied, wrapped so the field never empties
  private parallaxY(y: number, depth = 1, h: number, margin = 20): number {
    const offset = this.scrollY * depth * PARALLAX;
    if (!offset) {
      return y;
    }
    const span = h + margin * 2;
    return ((((y - offset + margin) % span) + span) % span) - margin;
  }

  // pre-rendered radial glow, much cheaper than shadowBlur for lots of small lights
  private glowSprite(color: string, soft = false): HTMLCanvasElement {
    const key = `${color}${soft ? ':soft' : ''}`;
    let sprite = this.glowSprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 64;
      const g = sprite.getContext('2d');
      if (g) {
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        if (soft) {
          grad.addColorStop(0, `${color}cc`);
          grad.addColorStop(0.5, `${color}55`);
        } else {
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.15, color);
          grad.addColorStop(0.4, `${color}66`);
        }
        grad.addColorStop(1, `${color}00`);
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
      }
      this.glowSprites.set(key, sprite);
    }
    return sprite;
  }

  private drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(this.glowSprite(color), x - r * 4, y - r * 4, r * 8, r * 8);
  }
}
