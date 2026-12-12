import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { THEME_DESTINATIONS, ThemeService } from './theme.service';

const fontLinks = () =>
  Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]'), link => link.href);

const reset = () => {
  localStorage.clear();
  document.head.querySelectorAll('link').forEach(link => link.remove());
};

describe('ThemeService fonts', () => {
  beforeEach(reset);
  afterEach(reset);

  it('asks for nothing on a theme with a system font', () => {
    TestBed.inject(ThemeService);
    TestBed.tick();
    expect(document.head.querySelectorAll('link[href*="fonts.g"]').length).toBe(0);
  });

  it('loads only the font of the saved theme', () => {
    localStorage.setItem('theme', 'greek');
    TestBed.inject(ThemeService);
    TestBed.tick();
    expect(fontLinks()).toEqual(['https://fonts.googleapis.com/css2?family=Mate+SC&display=swap']);
  });

  it('loads each font once, when its theme is first picked', () => {
    const service = TestBed.inject(ThemeService);
    for (const theme of ['stars', 'dark', 'axiom', 'stars']) {
      service.setTheme(theme);
      TestBed.tick();
    }
    expect(fontLinks()).toEqual([
      'https://fonts.googleapis.com/css2?family=Cinzel:wght@400..700&display=swap',
      'https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap'
    ]);
    expect(document.head.querySelectorAll('link[rel="preconnect"]').length).toBe(1);
  });

  it('matches the font used in each theme stylesheet', () => {
    for (const { id, font } of THEME_DESTINATIONS) {
      const scss = readFileSync(join(process.cwd(), 'src/scss-theme/themes', `_${id}.scss`), 'utf8');
      const used = /--theme-header-font: "([^"]+)"/.exec(scss)?.[1];
      expect(font?.split(':')[0].replaceAll('+', ' ') ?? 'Segoe UI', id).toBe(used);
    }
  });
});
