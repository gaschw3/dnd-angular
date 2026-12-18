import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, forwardRef, inject, input, signal, viewChild } from '@angular/core';

import { LoreBlock, LoreWidget } from 'src/app/models/lore';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

type Tier = 'prime' | 'energy' | 'elemental' | 'para' | 'quasi' | 'tri' | 'dream' | 'imagination' | 'nightmare';
type Axis = 'x' | 'y' | 'z';
type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

interface Plane {
  id: string;
  name: string;
  label: string;
  tier: Tier;
  dir: Vec3;
  color: string;
  rgb: Rgb;
  lightColor: string;
  darkColor: string;
  isDark: boolean;
  layer: 'inner' | 'dream';
  pos: { x: number; y: number; z: number; w: number };
  neighbours: Plane[];
  confluents: Plane[];
}

interface Link {
  a: Plane;
  b: Plane;
  kind: 'inner' | 'dream' | 'confluence';
}

interface Projected {
  sx: number;
  sy: number;
  depth: number;
  size: number;
}

interface FrameTransform {
  axis: Axis;
  c4: number;
  s4: number;
  cy: number;
  sy: number;
  cx: number;
  sx: number;
}

const R = 300; // Inner Planes radius
const DREAM_R = 240; // Plane of Dreams radius
const DREAM_W = -400; // Plane of Dreams offset along the fourth axis; at a 180° turn it wraps the Inner Planes
const W_CAMERA = 800; // 4D viewer distance along w
const FOCAL = 1100; // 3D perspective distance
const FIT_SPAN = 740; // world units that fit across the shorter side of the canvas
const DREAM_LINK_RGB: Rgb = [232, 121, 249];
const DEFAULT_VIEW = { rotX: 20, rotY: 35, zoom: 1 };
const SPIN_DEG_PER_SEC = 15;
const SPIN4_DEG_PER_SEC = 24;

const TIER_NAMES: Record<Tier, string> = {
  prime: 'Prime Material',
  energy: 'Energy Plane',
  elemental: 'Elemental Plane',
  para: 'Para-Elemental Plane',
  quasi: 'Quasi-Elemental Plane',
  tri: 'Quasi-Para-Elemental Plane',
  dream: 'Plane of Dreams',
  imagination: 'Plane of Dreams (Imagination)',
  nightmare: 'Plane of Dreams (Nightmare)'
};

const FILTERS: { tier: Tier; label: string }[] = [
  { tier: 'energy', label: 'Energy' },
  { tier: 'elemental', label: 'Elements' },
  { tier: 'para', label: 'Para-elements' },
  { tier: 'quasi', label: 'Quasi-elements' },
  { tier: 'tri', label: 'Quasi-para-elements' },
  { tier: 'dream', label: 'Dream' },
  { tier: 'imagination', label: 'Imagination' },
  { tier: 'nightmare', label: 'Nightmare' },
  { tier: 'prime', label: 'Prime Material' }
];

// orb diameter by tier
const TIER_SIZE: Record<Tier, number> = { prime: 40, energy: 30, elemental: 30, para: 20, quasi: 18, tri: 15, dream: 25, imagination: 15, nightmare: 15 };
const DREAM_TIERS = new Set<Tier>(['dream', 'imagination', 'nightmare']);
const SMALL_LABEL = new Set<Tier>(['quasi', 'tri', 'imagination', 'nightmare']);

// Directions use y as up: +y is the Positive pole, -y the Negative pole.
// The equator runs Air (-x), Water (-z), Earth (+x), Fire (+z).
const SEEDS: { name: string; tier: Tier; dir: Vec3; color?: string }[] = [
  { name: 'Prime Material', tier: 'prime', dir: [0, 0, 0], color: '#38bdf8' },

  { name: 'Positive', tier: 'energy', dir: [0, 1, 0], color: '#ffffff' },
  { name: 'Negative', tier: 'energy', dir: [0, -1, 0], color: '#000000' },

  { name: 'Air', tier: 'elemental', dir: [-1, 0, 0], color: '#a2c95c' },
  { name: 'Water', tier: 'elemental', dir: [0, 0, -1], color: '#24c2f2' },
  { name: 'Earth', tier: 'elemental', dir: [1, 0, 0], color: '#f4eb27' },
  { name: 'Fire', tier: 'elemental', dir: [0, 0, 1], color: '#f22727' },

  { name: 'Ice', tier: 'para', dir: [-1, 0, -1], color: '#78c7c1' },
  { name: 'Wood', tier: 'para', dir: [1, 0, -1], color: '#9a6b3f' },
  { name: 'Metal', tier: 'para', dir: [1, 0, 1], color: '#b8c2cf' },
  { name: 'Lightning', tier: 'para', dir: [-1, 0, 1], color: '#c6fd6c' },

  { name: 'Spark', tier: 'quasi', dir: [0, 1, 1], color: '#ffb347' },
  { name: 'Blood', tier: 'quasi', dir: [0, 1, -1], color: '#b3142f' },
  { name: 'Breath', tier: 'quasi', dir: [-1, 1, 0], color: '#d9f2e6' },
  { name: 'Bone', tier: 'quasi', dir: [1, 1, 0], color: '#e8dcc0' },
  { name: 'Ash', tier: 'quasi', dir: [0, -1, 1], color: '#6b6461' },
  { name: 'Acid', tier: 'quasi', dir: [0, -1, -1], color: '#a6d608' },
  { name: 'Poison', tier: 'quasi', dir: [-1, -1, 0], color: '#6e8a43' },
  { name: 'Dust', tier: 'quasi', dir: [1, -1, 0], color: '#9c8f7a' },

  { name: 'Rainbow', tier: 'tri', dir: [-1, 1, -1], color: '#c8e7f0' },
  { name: 'Radiance', tier: 'tri', dir: [-1, 1, 1], color: '#f1c8c9' },
  { name: 'Salt', tier: 'tri', dir: [-1, -1, -1], color: '#245a6b' },
  { name: 'Ooze', tier: 'tri', dir: [1, -1, -1], color: '#c1dca8' },
  { name: 'Magma', tier: 'tri', dir: [1, 1, 1], color: '#f4a52a' },
  { name: 'Obsidian', tier: 'tri', dir: [1, -1, 1], color: '#3a3045' },
  { name: 'Clay', tier: 'tri', dir: [1, 1, -1], color: '#c4733f' },
  { name: 'Vacuum', tier: 'tri', dir: [-1, -1, 1], color: '#1e1b4b' },

  // each Dream element sits between, and is confluent with, two elements
  { name: 'Will', tier: 'dream', dir: [1, 0, 1], color: '#f0569a' },
  { name: 'Emotion', tier: 'dream', dir: [-1, 0, -1], color: '#7c7cf0' },
  { name: 'Thought', tier: 'dream', dir: [-1, 0, 1], color: '#c9b8f5' },
  { name: 'Memory', tier: 'dream', dir: [1, 0, -1], color: '#c98bb9' },

  // Dream's Positive half, tinted from the element below
  { name: 'Growth', tier: 'imagination', dir: [1, 1, 1] },
  { name: 'Wonder', tier: 'imagination', dir: [-1, 1, -1] },
  { name: 'Song', tier: 'imagination', dir: [-1, 1, 1] },
  { name: 'Craft', tier: 'imagination', dir: [1, 1, -1] },

  // Dream's Negative half, shaded from the element above
  { name: 'Hunger', tier: 'nightmare', dir: [1, -1, 1] },
  { name: 'Fear', tier: 'nightmare', dir: [-1, -1, -1] },
  { name: 'Madness', tier: 'nightmare', dir: [-1, -1, 1] },
  { name: 'Illusion', tier: 'nightmare', dir: [1, -1, -1] }
];

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

function rgba([r, g, b]: Rgb, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nonZero = (d: Vec3) => d.filter(v => v !== 0).length;
const flat = (d: Vec3): Vec3 => [d[0], 0, d[2]];

// Truncated cuboctahedron with thin edge strips: the pure planes are octagons, each para or quasi strip
// runs between its two pure planes, and each corner borders its three. Strips and corners meet only at tips.
function innerAdjacent(a: Plane, b: Plane): boolean {
  const na = nonZero(a.dir);
  const nb = nonZero(b.dir);
  if (na > nb) {
    return innerAdjacent(b, a);
  }
  return na === 1 && nb >= 2 && dot(a.dir, b.dir) === 1;
}

// Elongated square bipyramid: band squares, plus a triangle above and below each
function dreamAdjacent(a: Plane, b: Plane): boolean {
  const ya = a.dir[1];
  const yb = b.dir[1];
  const fa = flat(a.dir);
  const fb = flat(b.dir);
  if (ya === 0 && yb === 0) {
    return dot(fa, fb) === 0;
  }
  if (ya === 0 || yb === 0) {
    return dot(fa, fb) > 0;
  }
  return ya === yb && dot(fa, fb) === 0;
}

function placeIn4d(tier: Tier, dir: Vec3): Plane['pos'] {
  if (DREAM_TIERS.has(tier)) {
    // bipyramid: band on the equator, triangles 45° above or below their square
    const h = Math.hypot(dir[0], dir[2]) || 1;
    const tilt = dir[1] ? Math.SQRT1_2 : 1;
    return { x: (dir[0] / h) * tilt * DREAM_R, y: Math.sign(dir[1]) * Math.SQRT1_2 * DREAM_R, z: (dir[2] / h) * tilt * DREAM_R, w: DREAM_W };
  }
  const len = Math.hypot(...dir) || 1;
  return { x: (dir[0] / len) * R, y: (dir[1] / len) * R, z: (dir[2] / len) * R, w: 0 };
}

function buildCosmology(): { planes: Plane[]; links: Link[] } {
  const planes: Plane[] = SEEDS.map(seed => ({
    id: seed.name.toLowerCase(),
    name: seed.name,
    label: seed.name.toUpperCase(),
    tier: seed.tier,
    dir: seed.dir,
    color: seed.color ?? '',
    rgb: [0, 0, 0],
    lightColor: '',
    darkColor: '',
    isDark: false,
    layer: DREAM_TIERS.has(seed.tier) ? 'dream' : 'inner',
    pos: placeIn4d(seed.tier, seed.dir),
    neighbours: [],
    confluents: []
  }));

  const links: Link[] = [];
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      const a = planes[i];
      const b = planes[j];
      if (a.tier === 'prime' || b.tier === 'prime') {
        continue;
      }
      let kind: Link['kind'] | null;
      if (a.layer === 'inner' && b.layer === 'inner') {
        kind = innerAdjacent(a, b) ? 'inner' : null;
      } else if (a.layer === 'dream' && b.layer === 'dream') {
        kind = dreamAdjacent(a, b) ? 'dream' : null;
      } else {
        // each Dream element reaches the two elements it sits between
        const [d, e] = a.layer === 'dream' ? [a, b] : [b, a];
        kind = d.tier === 'dream' && e.tier === 'elemental' && dot(d.dir, e.dir) === 1 ? 'confluence' : null;
      }
      if (kind) {
        links.push({ a, b, kind });
        const list = kind === 'confluence' ? 'confluents' : 'neighbours';
        a[list].push(b);
        b[list].push(a);
      }
    }
  }

  for (const p of planes) {
    if (p.tier === 'imagination' || p.tier === 'nightmare') {
      // tinted from the Dream element it caps
      const base = p.neighbours.find(n => n.tier === 'dream')?.color ?? '#e879f9';
      p.color = p.dir[1] > 0 ? mix(base, '#ffffff', 0.35) : mix(base, '#000000', 0.45);
    }
    p.rgb = hexToRgb(p.color);
    p.lightColor = mix(p.color, '#ffffff', 0.45);
    p.darkColor = mix(p.color, '#000000', 0.5);
    // perceived brightness so dark spheres get a clearer rim against the dark stage
    p.isDark = 0.299 * p.rgb[0] + 0.587 * p.rgb[1] + 0.114 * p.rgb[2] < 65;
  }
  return { planes, links };
}

const { planes: PLANES, links: LINKS } = buildCosmology();
const PLANE_BY_ID = new Map(PLANES.map(p => [p.id, p]));
let nextWidgetId = 0;

const plainText = (html: string) => html.replace(/<[^>]+>/g, '').trim();

// :::planes{title="…"}
//   A turnable 4D model of the Inner Planes with the Plane of Dreams one dimension over.
//   Text before the first section shows until a plane is picked; "== Plane Name" sections describe each plane.
@Component({
  selector: 'app-lore-planes',
  imports: [forwardRef(() => LoreBlocksComponent)],
  templateUrl: './planes.component.html',
  styleUrls: ['./planes.component.scss']
})
export class LorePlanesComponent {
  readonly widget = input.required<LoreWidget>();

  readonly filters = FILTERS.map(f => ({ ...f, count: PLANES.filter(p => p.tier === f.tier).length }));
  readonly planeGroups = FILTERS.map(f => ({ label: TIER_NAMES[f.tier], planes: PLANES.filter(p => p.tier === f.tier) }));
  readonly tierNames = TIER_NAMES;
  readonly turnPresets = [0, 90, 180] as const;
  readonly confluenceGradId = `lore-planes-confluence-${++nextWidgetId}`;

  readonly turn = signal(0);
  readonly axis = signal<Axis>('x');
  readonly spin = signal(false);
  readonly spin4 = signal(false);
  readonly showBorders = signal(true);
  readonly hiddenTiers = signal<ReadonlySet<Tier>>(new Set());
  readonly selectedId = signal<string | null>(null);
  readonly fullscreen = signal(false);
  // fullscreen starts below the navbar so the navbar stays usable
  readonly fullscreenTop = signal(0);
  readonly stageFocused = signal(false);

  readonly title = computed(() => this.widget().attrs['title'] || 'The Inner Planes');
  readonly selected = computed(() => PLANE_BY_ID.get(this.selectedId() ?? '') ?? null);

  private readonly descriptions = computed(
    () => new Map(this.widget().sections.map(section => [plainText(section.titles[0] ?? '').toLowerCase(), section.body]))
  );

  readonly cardBody = computed<LoreBlock[]>(() => {
    const plane = this.selected();
    return plane ? (this.descriptions().get(plane.id) ?? []) : this.widget().body;
  });

  private readonly stageRef = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);

  // view state that only the canvas reads, so it stays out of signals
  private rotX = DEFAULT_VIEW.rotX;
  private rotY = DEFAULT_VIEW.rotY;
  private zoom = DEFAULT_VIEW.zoom;
  private turnAngle = 0;
  private hoverId: string | null = null;
  private activePointerId: number | null = null;
  private moved = false;
  private lastX = 0;
  private lastY = 0;

  private ctx: CanvasRenderingContext2D | null = null;
  private font = 'sans-serif';
  private labelWidths = new Map<Plane, number>();
  private width = 0;
  private height = 0;
  private fit = 1;
  private frame = 0;
  private lastFrameTime = 0;
  private onScreen = true;
  private prevBodyOverflow: string | null = null;
  private screens = new Map<Plane, Projected>();
  private hitRadii = new Map<Plane, number>();
  private drawn: Plane[] = [];

  constructor() {
    effect(() => {
      this.turn();
      this.axis();
      this.spin();
      this.spin4();
      this.showBorders();
      this.hiddenTiers();
      this.selectedId();
      this.requestDraw();
    });

    afterNextRender(() => {
      const stage = this.stageRef().nativeElement;
      const canvas = this.canvasRef().nativeElement;
      this.ctx = canvas.getContext('2d');
      this.font = getComputedStyle(canvas).fontFamily || this.font;
      this.cacheLabelWidths();

      const resize = new ResizeObserver(() => this.resize());
      resize.observe(canvas);
      const visibility = new IntersectionObserver(([entry]) => {
        this.onScreen = entry.isIntersecting;
        this.requestDraw();
      });
      visibility.observe(canvas);

      const listeners = new AbortController();
      const opts = { signal: listeners.signal };

      // listened to directly so hovering and dragging don't run change detection
      canvas.addEventListener('pointerdown', e => this.onPointerDown(e), opts);
      canvas.addEventListener('pointermove', e => this.onPointerMove(e), opts);
      canvas.addEventListener('pointerup', e => this.onPointerUp(e), opts);
      canvas.addEventListener('pointercancel', e => this.endDrag(e.pointerId), opts);
      canvas.addEventListener('pointerleave', () => this.setHover(null), opts);
      canvas.addEventListener('wheel', e => this.onWheel(e), { passive: false, signal: listeners.signal });
      stage.addEventListener('focusin', () => this.stageFocused.set(true), opts);
      stage.addEventListener('focusout', e => {
        if (!stage.contains(e.relatedTarget as Node | null)) {
          this.stageFocused.set(false);
        }
      }, opts);
      window.addEventListener('keydown', e => this.onKeyDown(e), opts);
      window.addEventListener('resize', () => this.fullscreen() && this.measureNavbar(), opts);

      this.destroyRef.onDestroy(() => {
        listeners.abort();
        resize.disconnect();
        visibility.disconnect();
        cancelAnimationFrame(this.frame);
        this.restoreBodyOverflow();
      });
      this.resize();
    });
  }

  select(id: string | null): void {
    const next = id || null;
    if (next) {
      const plane = PLANE_BY_ID.get(next);
      if (plane && this.hiddenTiers().has(plane.tier)) {
        this.toggleTier(plane.tier);
      }
    }
    this.selectedId.set(next);
  }

  toggleTier(tier: Tier): void {
    this.hiddenTiers.update(hidden => {
      const next = new Set(hidden);
      if (!next.delete(tier)) {
        next.add(tier);
      }
      return next;
    });
  }

  setTurn(degrees: number): void {
    this.turnAngle = ((degrees % 360) + 360) % 360;
    const rounded = Math.round(this.turnAngle) % 360;
    if (this.turn() !== rounded) {
      this.turn.set(rounded);
    } else {
      this.requestDraw();
    }
  }

  zoomBy(factor: number): void {
    this.zoom = Math.max(0.4, Math.min(2.2, this.zoom * factor));
    this.requestDraw();
  }

  reset(): void {
    this.rotX = DEFAULT_VIEW.rotX;
    this.rotY = DEFAULT_VIEW.rotY;
    this.zoom = DEFAULT_VIEW.zoom;
    this.setTurn(0);
    this.requestDraw();
  }

  toggleFullscreen(next = !this.fullscreen()): void {
    if (next === this.fullscreen()) {
      return;
    }
    this.fullscreen.set(next);
    if (next) {
      this.measureNavbar();
      this.prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.body.classList.add('lore-planes-fullscreen');
    } else {
      this.restoreBodyOverflow();
    }
  }

  private measureNavbar(): void {
    const navbar = document.querySelector('.navbar.sticky-top');
    this.fullscreenTop.set(Math.max(0, Math.round(navbar?.getBoundingClientRect().bottom ?? 0)));
  }

  private restoreBodyOverflow(): void {
    document.body.classList.remove('lore-planes-fullscreen');
    if (this.prevBodyOverflow !== null) {
      document.body.style.overflow = this.prevBodyOverflow;
      this.prevBodyOverflow = null;
    }
  }

  private cacheLabelWidths(): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    this.labelWidths.clear();
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = '0.5px';
    }
    for (const p of PLANES) {
      const fontSize = SMALL_LABEL.has(p.tier) ? 9.5 : 11;
      ctx.font = `600 ${fontSize}px ${this.font}`;
      this.labelWidths.set(p, ctx.measureText(p.label).width);
    }
  }

  private requestDraw(): void {
    if (!this.frame && this.ctx) {
      this.frame = requestAnimationFrame(now => this.tick(now));
    }
  }

  private tick(now: number): void {
    this.frame = 0;
    const dt = this.lastFrameTime ? Math.min((now - this.lastFrameTime) / 1000, 0.1) : 0;
    const moving = (this.onScreen || this.fullscreen()) && (this.spin() || this.spin4());
    this.lastFrameTime = moving ? now : 0;

    if (moving && dt > 0) {
      if (this.spin() && this.activePointerId === null) {
        this.rotY += SPIN_DEG_PER_SEC * dt;
      }
      if (this.spin4()) {
        this.turnAngle = (this.turnAngle + SPIN4_DEG_PER_SEC * dt) % 360;
        const rounded = Math.round(this.turnAngle) % 360;
        if (this.turn() !== rounded) {
          this.turn.set(rounded);
        }
      }
    }
    this.draw();
    if (moving) {
      this.requestDraw();
    }
  }

  private resize(): void {
    const canvas = this.canvasRef().nativeElement;
    const dpr = window.devicePixelRatio || 1;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    canvas.width = Math.round(this.width * dpr);
    canvas.height = Math.round(this.height * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fit = Math.min(this.width, this.height) / FIT_SPAN;
    this.requestDraw();
  }

  // 4D rotation in the plane of one spatial axis and w, perspective down to 3D,
  // then the camera's yaw and pitch, then perspective down to the screen
  private project(pos: Plane['pos'], t: FrameTransform): Projected {
    let qx = pos.x;
    let qy = pos.y;
    let qz = pos.z;
    let qw: number;

    if (t.axis === 'x') {
      qx = pos.x * t.c4 - pos.w * t.s4;
      qw = pos.x * t.s4 + pos.w * t.c4;
    } else if (t.axis === 'y') {
      qy = pos.y * t.c4 - pos.w * t.s4;
      qw = pos.y * t.s4 + pos.w * t.c4;
    } else {
      qz = pos.z * t.c4 - pos.w * t.s4;
      qw = pos.z * t.s4 + pos.w * t.c4;
    }

    const f4 = W_CAMERA / Math.max(W_CAMERA - qw, 100);
    const scale = f4 * this.zoom;
    const x = qx * scale;
    const y = qy * scale;
    const z = qz * scale;

    const x1 = x * t.cy + z * t.sy;
    const z1 = -x * t.sy + z * t.cy;
    const y2 = y * t.cx - z1 * t.sx;
    const z2 = y * t.sx + z1 * t.cx;

    const s3 = FOCAL / Math.max(FOCAL - z2, 150);
    return {
      sx: this.width / 2 + x1 * s3 * this.fit,
      sy: this.height / 2 - y2 * s3 * this.fit,
      depth: z2,
      size: s3 * Math.sqrt(f4) * this.zoom
    };
  }

  // far things fade a little
  private depthAlpha(depth: number): number {
    const t = (depth + R * 1.5) / (R * 3);
    return Math.max(0.35, Math.min(1, 0.45 + t * 0.55));
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || !this.width) {
      return;
    }
    ctx.clearRect(0, 0, this.width, this.height);

    const a4 = (this.turnAngle * Math.PI) / 180;
    const ry = (this.rotY * Math.PI) / 180;
    const rx = (this.rotX * Math.PI) / 180;
    const transform: FrameTransform = {
      axis: this.axis(),
      c4: Math.cos(a4),
      s4: Math.sin(a4),
      cy: Math.cos(ry),
      sy: Math.sin(ry),
      cx: Math.cos(rx),
      sx: Math.sin(rx)
    };

    const selected = PLANE_BY_ID.get(this.selectedId() ?? '') ?? null;
    const hovered = PLANE_BY_ID.get(this.hoverId ?? '') ?? null;
    const anchor = selected ?? hovered;
    const hidden = this.hiddenTiers();
    const visible = (p: Plane) => !hidden.has(p.tier);

    for (const p of PLANES) {
      this.screens.set(p, this.project(p.pos, transform));
    }

    if (this.showBorders()) {
      for (const link of LINKS) {
        if (visible(link.a) && visible(link.b)) {
          const touched = link.a === anchor || link.b === anchor || link.a === hovered || link.b === hovered;
          this.drawLink(ctx, link, touched);
        }
      }
      ctx.setLineDash([]);
    }

    // on a small canvas the little planes only label themselves when they or a neighbour are in focus
    const nearAnchor = new Set(anchor ? [anchor, ...anchor.neighbours, ...anchor.confluents] : []);
    const roomy = this.fit >= 0.75;
    this.drawn = PLANES.filter(visible).sort((a, b) => this.screens.get(a)!.depth - this.screens.get(b)!.depth);

    const topLabels: { plane: Plane; r: number }[] = [];
    for (const p of this.drawn) {
      const isSelected = p === selected;
      const isHovered = p === hovered;
      const dimmed = !!anchor && !nearAnchor.has(p) && !isHovered;
      const labelled = roomy || !SMALL_LABEL.has(p.tier) || nearAnchor.has(p) || isHovered;
      const deferLabel = isSelected || isHovered;
      const r = this.drawNode(ctx, p, isSelected, isHovered, dimmed, labelled && !deferLabel);
      if (deferLabel) {
        topLabels.push({ plane: p, r });
      }
    }

    // draw focused labels last so closer spheres never bury them
    for (const { plane, r } of topLabels) {
      this.drawLabel(ctx, plane, r, true, 1);
    }
    ctx.globalAlpha = 1;
  }

  private drawLink(ctx: CanvasRenderingContext2D, link: Link, touched: boolean): void {
    const A = this.screens.get(link.a)!;
    const B = this.screens.get(link.b)!;
    const alpha = this.depthAlpha((A.depth + B.depth) / 2);

    if (link.kind === 'inner') {
      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(touched ? 0.6 : 0.14) * alpha})`;
      ctx.lineWidth = touched ? 1.5 : 1;
    } else if (link.kind === 'dream') {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = rgba(DREAM_LINK_RGB, (touched ? 0.85 : 0.35) * alpha);
      ctx.lineWidth = touched ? 1.5 : 1;
    } else {
      ctx.setLineDash([]);
      const grad = ctx.createLinearGradient(A.sx, A.sy, B.sx, B.sy);
      const lineAlpha = (touched ? 1 : 0.75) * alpha;
      grad.addColorStop(0, rgba(link.a.rgb, lineAlpha));
      grad.addColorStop(1, rgba(link.b.rgb, lineAlpha));
      ctx.strokeStyle = grad;
      ctx.lineWidth = touched ? 3 : 2;
    }
    ctx.beginPath();
    ctx.moveTo(A.sx, A.sy);
    ctx.lineTo(B.sx, B.sy);
    ctx.stroke();
  }

  private drawNode(ctx: CanvasRenderingContext2D, p: Plane, isSelected: boolean, isHovered: boolean, dimmed: boolean, drawInlineLabel: boolean): number {
    const S = this.screens.get(p)!;
    const nodeScale = Math.max(0.65, Math.min(1, this.fit * 1.15));
    const scaleBoost = isSelected ? 1.35 : isHovered ? 1.2 : 1;
    const r = (TIER_SIZE[p.tier] / 2) * S.size * nodeScale * scaleBoost;
    this.hitRadii.set(p, r + 4);

    const alpha = isSelected || isHovered ? 1 : this.depthAlpha(S.depth) * (dimmed ? 0.38 : 1);
    ctx.globalAlpha = alpha;

    // shaded sphere
    const grad = ctx.createRadialGradient(S.sx - r * 0.35, S.sy - r * 0.35, r * 0.1, S.sx, S.sy, r);
    grad.addColorStop(0, p.lightColor);
    grad.addColorStop(0.6, p.color);
    grad.addColorStop(1, p.darkColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(S.sx, S.sy, r, 0, Math.PI * 2);
    ctx.fill();

    // dashed for the Plane of Dreams, a white ring for Prime and whatever is in focus
    if (isSelected) {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
    } else if (isHovered) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.6;
    } else if (p.layer === 'dream') {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(245, 208, 254, 0.8)';
      ctx.lineWidth = 1.2;
    } else if (p.tier === 'prime') {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
    } else {
      ctx.setLineDash([]);
      ctx.strokeStyle = p.isDark ? 'rgba(255, 255, 255, 0.5)' : 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = p.isDark ? 1.25 : 1;
    }
    ctx.stroke();

    if (drawInlineLabel) {
      this.drawLabel(ctx, p, r, false, alpha);
    }
    return r;
  }

  private drawLabel(ctx: CanvasRenderingContext2D, p: Plane, r: number, highlighted: boolean, baseAlpha: number): void {
    const S = this.screens.get(p)!;
    const small = SMALL_LABEL.has(p.tier);
    const fontSize = small ? 9.5 : 11;
    ctx.setLineDash([]);
    ctx.font = `600 ${fontSize}px ${this.font}`;
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = '0.5px';
    }
    const padX = 6;
    const textWidth = this.labelWidths.get(p) ?? ctx.measureText(p.label).width;
    const w = textWidth + padX * 2;
    const h = fontSize + 6;
    const lx = S.sx - w / 2;
    const ly = S.sy + r + 6;
    ctx.globalAlpha = small && !highlighted ? baseAlpha * 0.85 : baseAlpha;
    ctx.fillStyle = highlighted ? 'rgba(11, 12, 16, 0.9)' : 'rgba(11, 12, 16, 0.75)';
    ctx.strokeStyle = highlighted ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(lx, ly, w, h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.layer === 'dream' ? '#f5d0fe' : '#e2e8f0';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.label, lx + padX, ly + h / 2 + 0.5);
  }

  private planeAt(e: PointerEvent): Plane | null {
    const rect = this.canvasRef().nativeElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    for (let i = this.drawn.length - 1; i >= 0; i--) {
      const p = this.drawn[i];
      const S = this.screens.get(p)!;
      if (Math.hypot(S.sx - x, S.sy - y) <= (this.hitRadii.get(p) ?? 0)) {
        return p;
      }
    }
    return null;
  }

  private setHover(id: string | null): void {
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.canvasRef().nativeElement.classList.toggle('is-hovering', !!id);
      this.requestDraw();
    }
  }

  // a press that barely moves counts as a click
  private onPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (this.activePointerId !== null) {
      return;
    }
    const canvas = this.canvasRef().nativeElement;
    canvas.focus({ preventScroll: true });
    this.activePointerId = e.pointerId;
    this.moved = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.activePointerId === null) {
      this.setHover(this.planeAt(e)?.id ?? null);
      return;
    }
    if (e.pointerId !== this.activePointerId) {
      return;
    }
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (!this.moved && Math.abs(dx) + Math.abs(dy) <= 3) {
      return;
    }
    this.moved = true;
    this.rotY += dx * 0.4;
    this.rotX = Math.max(-85, Math.min(85, this.rotX + dy * 0.4));
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.canvasRef().nativeElement.classList.add('is-dragging');
    this.requestDraw();
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.activePointerId) {
      return;
    }
    if (!this.moved) {
      this.select(this.planeAt(e)?.id ?? null);
    }
    this.endDrag(e.pointerId);
  }

  private endDrag(pointerId: number): void {
    if (pointerId !== this.activePointerId) {
      return;
    }
    this.activePointerId = null;
    this.canvasRef().nativeElement.classList.remove('is-dragging');
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Escape') {
      return;
    }
    if (this.fullscreen()) {
      this.toggleFullscreen(false);
    } else if (this.stageRef().nativeElement.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }

  // scroll zooms when the map is focused, in fullscreen, or with ctrl/pinch; otherwise the page scrolls normally
  private onWheel(e: WheelEvent): void {
    if (e.ctrlKey || e.metaKey || this.fullscreen() || this.stageRef().nativeElement.contains(document.activeElement)) {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.002));
    }
  }
}
