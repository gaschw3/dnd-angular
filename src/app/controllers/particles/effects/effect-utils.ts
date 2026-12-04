// Helpers shared by the Occultum theme effects.

export const TAU = Math.PI * 2;

export const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// free-floating particles shift by scrollY x depth x this
export const PARALLAX = 0.1;

export function parallaxY(y: number, depth: number, h: number, scrollY: number, margin = 20): number {
  const offset = scrollY * depth * PARALLAX;
  if (!offset) {
    return y;
  }
  const span = h + margin * 2;
  return ((((y - offset + margin) % span) + span) % span) - margin;
}

const glowSprites = new Map<string, HTMLCanvasElement>();

// pre-rendered radial glow, than blurring individually all the time
// colors must be #xxyyzz so alpha can be added
export function glowSprite(color: string, soft = false): HTMLCanvasElement {
  const key = `${color}${soft ? ':soft' : ''}`;
  let sprite = glowSprites.get(key);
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
    glowSprites.set(key, sprite);
  }
  return sprite;
}

// a glowing dot of radius r (its glow reaches ~4r)
export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(glowSprite(color), x - r * 4, y - r * 4, r * 8, r * 8);
}
