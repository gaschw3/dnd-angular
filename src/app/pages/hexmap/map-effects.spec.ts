import { describe, expect, it } from 'vitest';

import { isNighttime, randomDelay } from './map-effects';

describe('map-effects', () => {
  it('treats 8 PM through 5:59 AM local time as nighttime', () => {
    expect(isNighttime(new Date(2026, 5, 1, 19, 59))).toBe(false);
    expect(isNighttime(new Date(2026, 5, 1, 20, 0))).toBe(true);
    expect(isNighttime(new Date(2026, 5, 1, 23, 30))).toBe(true);
    expect(isNighttime(new Date(2026, 5, 1, 0, 0))).toBe(true);
    expect(isNighttime(new Date(2026, 5, 1, 5, 59))).toBe(true);
    expect(isNighttime(new Date(2026, 5, 1, 6, 0))).toBe(false);
    expect(isNighttime(new Date(2026, 5, 1, 13, 0))).toBe(false);
  });

  it('picks a delay within the configured range', () => {
    expect(randomDelay([5000, 15000], () => 0)).toBe(5000);
    expect(randomDelay([5000, 15000], () => 0.5)).toBe(10000);
    expect(randomDelay([5000, 15000], () => 1)).toBe(15000);
  });
});
