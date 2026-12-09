import {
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
const RESIZE_DEBOUNCE_MS = 120;
// matches MIRAGE_TILE in end-effect.ts and the 28vh mirage strip in particles.component.scss
const MIRAGE_TILE_PX = 256;
const MIRAGE_STRIP_VH = 0.28;

// Occultum effects. This component owns canvases, sizing, frames, and fading between themes
// Every theme has it's own file under ./effects and is created the first time it's selected.
@Component({
  selector: 'app-particles',
  templateUrl: './particles.component.html',
  styleUrls: ['./particles.component.scss']
})
export class ParticlesComponent {
  readonly theme = input('ice');
  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  readonly frontCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('frontCanvas');
  readonly cursorCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cursorCanvas');
  readonly mirageTileRef = viewChild<ElementRef<SVGElement>>('mirageTile');
  readonly mirageFadeRef = viewChild<ElementRef<SVGElement>>('mirageFade');
  readonly mirageOffsetARef = viewChild<ElementRef<SVGElement>>('mirageOffsetA');
  readonly mirageOffsetBRef = viewChild<ElementRef<SVGElement>>('mirageOffsetB');

  protected readonly reducedMotion = prefersReducedMotion;
  // Axiom swaps the mouse pointer for a snapping reticle; only with a real mouse, and not for reduced motion
  protected readonly lawCursor = !this.reducedMotion && (window.matchMedia?.('(pointer: fine)').matches ?? false);
  // SVG backdrop-filter refraction only renders in Chromium; Firefox & Safari get CSS haze instead
  protected readonly svgMirage =
    typeof CSS !== 'undefined' &&
    CSS.supports('backdrop-filter', 'url(#a)') &&
    !/Firefox|FxiOS/.test(navigator.userAgent) &&
    !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);

  // the theme whose effect is on screen; lags the input while the old effect fades out
  readonly activeTheme = signal('');
  readonly fading = signal(false);
  // viewport-matched bounds for Worldbreaker's SVG mirage filter (padded by one tile for seamless scrolling)
  readonly mirageWidth = signal(Math.ceil(window.innerWidth));
  readonly mirageStripHeight = signal(Math.ceil(window.innerHeight * MIRAGE_STRIP_VH));
  readonly mirageFilterWidth = computed(() => this.mirageWidth() + MIRAGE_TILE_PX);
  readonly mirageFilterHeight = computed(() => this.mirageStripHeight() + MIRAGE_TILE_PX);
  // effects drawn behind the page, and the ones that also draw some of their figures in front of it
  readonly behindContent = computed(() => ['rainbow', 'ice', 'stars', 'axiom'].includes(this.activeTheme()));
  readonly frontCanvas = computed(() => ['rainbow', 'ice'].includes(this.activeTheme()));

  // which effect each theme shows
  private readonly effectFactories: Record<string, () => ThemeEffect> = {
    ice: () => new IceEffect(),
    greek: () => new GreekEffect(),
    rainbow: () => new RainbowEffect(),
    end: () =>
      new EndEffect(() => {
        const tile = this.mirageTileRef()?.nativeElement;
        const fade = this.mirageFadeRef()?.nativeElement;
        const offsetA = this.mirageOffsetARef()?.nativeElement;
        const offsetB = this.mirageOffsetBRef()?.nativeElement;
        return tile && fade && offsetA && offsetB ? { tile, fade, offsetA, offsetB } : null;
      }),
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
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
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
      const canvas = this.canvasRef()?.nativeElement;
      const frontCanvas = this.frontCanvasRef()?.nativeElement;
      const cursorCanvas = this.cursorCanvasRef()?.nativeElement;
      untracked(() => {
        if (!canvas) {
          this.ctx = null;
          return;
        }
        this.ctx = canvas.getContext('2d');
        this.frontCtx = frontCanvas ? frontCanvas.getContext('2d') : null;
        this.cursorCtx = cursorCanvas ? cursorCanvas.getContext('2d') : null;
        // hide the real pointer while Axiom's reticle stands in for it
        document.documentElement.classList.toggle('law-cursor', !!this.cursorCtx);
        this.resize();
        this.startEffect(current);
      });
    });

    // attach pointer listeners directly rather than via @HostListener so mouse moves don't trigger Angular CD
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        this.current?.pointerMove?.(event.clientX, event.clientY);
      }
    };
    const onPointerLeave = () => this.current?.pointerLeave?.();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      document.documentElement.classList.remove('law-cursor');
      this.stopLoop();
      if (this.themeTimer !== null) {
        clearTimeout(this.themeTimer);
      }
      if (this.resizeTimer !== null) {
        clearTimeout(this.resizeTimer);
      }
      for (const fx of this.effects.values()) {
        fx.dispose?.();
      }
      this.effects.clear();
      this.current = null;
    });
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.resizeTimer !== null) {
      clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null;
      this.resize();
      this.startEffect(this.activeTheme());
    }, RESIZE_DEBOUNCE_MS);
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.hidden) {
      this.stopLoop();
    } else if (this.current) {
      this.startLoop();
    }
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
    if (this.current && this.current !== fx) {
      this.current.dispose?.();
    }
    this.current = fx ?? null;
    if (!this.current) {
      this.stopLoop();
      this.ctx?.clearRect(0, 0, this.width, this.height);
      return;
    }
    this.current.reset({
      width: this.width || window.innerWidth,
      height: this.height || window.innerHeight,
      dpr: this.dpr,
      navBottom: document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0
    });
    if (!document.hidden) {
      this.startLoop();
    }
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
    this.mirageWidth.set(Math.ceil(this.width));
    this.mirageStripHeight.set(Math.ceil(this.height * MIRAGE_STRIP_VH));

    const pw = Math.floor(this.width * dpr);
    const ph = Math.floor(this.height * dpr);
    for (const [el, ctx] of [
      [canvas, this.ctx],
      [this.frontCanvasRef()?.nativeElement, this.frontCtx],
      [this.cursorCanvasRef()?.nativeElement, this.cursorCtx]
    ] as const) {
      if (el && ctx) {
        if (el.width !== pw || el.height !== ph) {
          el.width = pw;
          el.height = ph;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) {
      return;
    }
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.renderFrame(this.reducedMotion ? dt * 0.2 : dt);
      if (this.current && !document.hidden) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderFrame(dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.current) {
      return;
    }
    ctx.clearRect(0, 0, this.width, this.height);
    this.current.draw({
      ctx,
      front: this.frontCtx,
      cursor: this.cursorCtx,
      dt,
      // parallax is off for reduced motion
      scrollY: this.reducedMotion ? 0 : window.scrollY
    });
  }
}
