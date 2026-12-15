let reducedMotionQuery: MediaQueryList | null | undefined;

export function prefersReducedMotion(): boolean {
  if (reducedMotionQuery === undefined) {
    reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  }
  return reducedMotionQuery?.matches ?? false;
}
