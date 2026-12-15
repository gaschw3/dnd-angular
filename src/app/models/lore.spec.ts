import { describe, expect, it } from 'vitest';

import { LoreSummary, formatLoreDate, loreSubtitle } from './lore';

describe('formatLoreDate', () => {
  const now = new Date(2026, 11, 13, 14, 30); // Dec 13, 2026 local

  it('returns null for missing or blank dates', () => {
    expect(formatLoreDate(undefined, now)).toBeNull();
    expect(formatLoreDate('', now)).toBeNull();
    expect(formatLoreDate('   ', now)).toBeNull();
  });

  it('formats same-day and recent past dates as relative Posted labels', () => {
    expect(formatLoreDate('2026-12-13', now)).toEqual({
      label: 'Posted today',
      full: 'December 13, 2026'
    });
    expect(formatLoreDate('2026-12-12', now)).toEqual({
      label: 'Posted: 1 day ago',
      full: 'December 12, 2026'
    });
    expect(formatLoreDate('2026-12-09', now)).toEqual({
      label: 'Posted: 4 days ago',
      full: 'December 9, 2026'
    });
    expect(formatLoreDate('2026-12-06', now)).toEqual({
      label: 'Posted: 1 week ago',
      full: 'December 6, 2026'
    });
    expect(formatLoreDate('2026-11-22', now)).toEqual({
      label: 'Posted: 3 weeks ago',
      full: 'November 22, 2026'
    });
  });

  it('formats dates 30+ days old or in the future as short publish dates', () => {
    expect(formatLoreDate('2026-11-13', now)).toEqual({
      label: 'Nov 13, 2026',
      full: 'November 13, 2026'
    });
    expect(formatLoreDate('2018-05-02', now)).toEqual({
      label: 'May 2, 2018',
      full: 'May 2, 2018'
    });
    expect(formatLoreDate('2026-12-20', now)).toEqual({
      label: 'Dec 20, 2026',
      full: 'December 20, 2026'
    });
  });

  it('falls back to raw text for non-ISO or invalid calendar dates', () => {
    expect(formatLoreDate('Spring 2026', now)).toEqual({
      label: 'Spring 2026',
      full: 'Spring 2026'
    });
    expect(formatLoreDate('2026-02-30', now)).toEqual({
      label: '2026-02-30',
      full: '2026-02-30'
    });
  });
});

describe('loreSubtitle', () => {
  const base: LoreSummary = {
    id: 'test-post',
    title: 'Test Post',
    category: 'essay',
    format: 'article',
    excerpt: 'Excerpt',
    tags: [],
    readingMinutes: 1,
    wordCount: 100,
    mentionedPlaces: [],
    mentionedLore: [],
    backlinks: []
  };

  it('omits Draft for published posts', () => {
    expect(loreSubtitle(base)).toBe('Lore Essay');
  });

  it('prefixes Draft for draft posts', () => {
    expect(loreSubtitle({ ...base, draft: true, subtitle: 'Notes' })).toBe('Draft · Lore Essay · Notes');
  });
});
