// Runs fn when  the browser is idle (Safari falls back to a 2 second delay, but who cares about Safari users?)
export function whenIdle(fn: () => void, timeoutMs = 5000): () => void {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(() => fn(), { timeout: timeoutMs });
    return () => cancelIdleCallback(handle);
  }
  const handle = setTimeout(fn, 2000);
  return () => clearTimeout(handle);
}
