import { describe, expect, it } from 'vitest';

import { clampPaneTop } from './sticky-pane.directive';

describe('clampPaneTop', () => {
  it('keeps a pane that fits the window under the navbar', () => {
    expect(clampPaneTop(70, 500, 900)).toBe(70);
    expect(clampPaneTop(-200, 500, 900)).toBe(70);
  });

  it('lets a longer pane ride up until its bottom shows, and back down to its top', () => {
    expect(clampPaneTop(-300, 3000, 900)).toBe(-300);
    expect(clampPaneTop(-5000, 3000, 900)).toBe(-2115);
    expect(clampPaneTop(400, 3000, 900)).toBe(70);
  });

  it('clears a taller top offset when a theme has a navbar overhang', () => {
    expect(clampPaneTop(88, 500, 900, 88)).toBe(88);
    expect(clampPaneTop(-200, 500, 900, 88)).toBe(88);
    expect(clampPaneTop(400, 3000, 900, 88)).toBe(88);
  });
});
