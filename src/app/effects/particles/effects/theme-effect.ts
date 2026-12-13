// interface every occultum theme follows

export interface EffectLayout {
  // viewport size in CSS pixels
  width: number;
  height: number;
  // device pixel ratio the canvases were sized for (capped at 2)
  dpr: number;
  navBottom: number;
}

export interface EffectFrame {
  // the main canvas
  ctx: CanvasRenderingContext2D;
  // the extra canvas in front of the page (Shizomi and Seven Cities)
  front: CanvasRenderingContext2D | null;
  // the cursor canvas above everything (just Axiom)
  cursor: CanvasRenderingContext2D | null;
  // seconds since the last frame
  dt: number;
  // page scroll for parallax
  scrollY: number;
}

export interface ThemeEffect {
  reset(layout: EffectLayout): void;
  draw(frame: EffectFrame): void;
  pointerMove?(x: number, y: number): void;
  pointerLeave?(): void;
  // called when switching away from and effect or destroying a host, to release large offscreen canvases / observers
  dispose?(): void;
}
