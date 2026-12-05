import {
  AfterViewInit,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { AxiomEffect } from './effects/axiom-effect';
import { prefersReducedMotion } from './effects/effect-utils';
import { EndEffect } from './effects/end-effect';
import { ForestEffect } from './effects/forest-effect';
import { GreekEffect } from './effects/greek-effect';
import { IceEffect } from './effects/ice-effect';
import { RainbowEffect } from './effects/rainbow-effect';
import { RoyalEffect } from './effects/royal-effect';
import { StarsEffect } from './effects/stars-effect';
import { ThemeEffect } from './effects/theme-effect';

// how long the old effect takes to fade out before a new theme's effect starts (matches the scss)
const THEME_FADE_MS = 350;

// The Occultum effects. This component owns the canvases, sizing, the frame loop and the fade between
// themes; each theme's effect lives in its own file under ./effects and is created the first time its
// theme is shown.
@Component({
  selector: 'app-particles',
  templateUrl: './particles.component.html',
  styleUrls: ['./particles.component.scss']
})
export class ParticlesComponent implements AfterViewInit {
  readonly theme = input('ice');
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  readonly frontCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('frontCanvas');
  readonly cursorCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cursorCanvas');
  readonly mirageOffsetRef = viewChild<ElementRef<SVGElement>>('mirageOffset');

  protected readonly reducedMotion = prefersReducedMotion;
  // Axiom swaps the mouse pointer for a snapping reticle; only with a real mouse, and not for reduced motion
  protected readonly lawCursor = !this.reducedMotion && (window.matchMedia?.('(pointer: fine)').matches ?? false);

  // the theme whose effect is on screen; lags the input while the old effect fades out
  readonly activeTheme = signal('');
  readonly fading = signal(false);
  // effects drawn behind the page, and the ones that also draw some of their figures in front of it
  readonly behindContent = computed(() => ['rainbow', 'ice', 'stars', 'axiom'].includes(this.activeTheme()));
  readonly frontCanvas = computed(() => ['rainbow', 'ice'].includes(this.activeTheme()));

  // which effect each theme shows
  private readonly effectFactories: Record<string, () => ThemeEffect> = {
    ice: () => new IceEffect(),
    greek: () => new GreekEffect(),
    rainbow: () => new RainbowEffect(),
    end: () => new EndEffect(() => this.mirageOffsetRef()?.nativeElement ?? null),
    forest: () => new ForestEffect(),
    royal: () => new RoyalEffect(),
    stars: () => new StarsEffect(),
    axiom: () => new AxiomEffect()
  };

  private destroyRef = inject(DestroyRef);
  private ctx: CanvasRenderingContext2D | null = null;
  private frontCtx: CanvasRenderingContext2D | null = null;
  private cursorCtx: CanvasRenderingContext2D | null = null;
  private effects = new Map<string, ThemeEffect>();
  private current: ThemeEffect | null = null;
  private rafId: number | null = null;
  private themeTimer: ReturnType<typeof setTimeout> | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private lastTime = 0;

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
        this.startEffect(current);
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

  ngAfterViewInit(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) {
      return;
    }
    this.ctx = canvas.getContext('2d');
    const frontCanvas = this.frontCanvasRef()?.nativeElement;
    this.frontCtx = frontCanvas ? frontCanvas.getContext('2d') : null;
    this.resize();
    this.startEffect(this.activeTheme());
    this.startLoop();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.resize();
    this.startEffect(this.activeTheme());
  }

  // effects that follow the pointer (Axiom's reticle) only follow a real mouse
  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'mouse') {
      this.current?.pointerMove?.(event.clientX, event.clientY);
    }
  }

  @HostListener('document:mouseleave')
  onPointerLeave(): void {
    this.current?.pointerLeave?.();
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

  // (re)starts the theme's effect for the current viewport, creating it the first time it's shown
  private startEffect(theme: string): void {
    let fx = this.effects.get(theme);
    if (!fx) {
      const create = this.effectFactories[theme];
      fx = create?.();
      if (fx) {
        this.effects.set(theme, fx);
      }
    }
    this.current = fx ?? null;
    this.current?.reset({
      width: this.width || window.innerWidth,
      height: this.height || window.innerHeight,
      dpr: this.dpr,
      navBottom: document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0
    });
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

    for (const [el, ctx] of [
      [this.frontCanvasRef()?.nativeElement, this.frontCtx],
      [this.cursorCanvasRef()?.nativeElement, this.cursorCtx]
    ] as const) {
      if (el && ctx) {
        el.width = canvas.width;
        el.height = canvas.height;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      if (!document.hidden) {
        // reduced motion runs everything at a fifth of the speed
        this.renderFrame(this.reducedMotion ? dt * 0.2 : dt);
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
    ctx.clearRect(0, 0, this.width, this.height);
    this.current?.draw({
      ctx,
      front: this.frontCtx,
      cursor: this.cursorCtx,
      dt,
      // parallax is off for reduced motion
      scrollY: this.reducedMotion ? 0 : window.scrollY
    });
  }
}
