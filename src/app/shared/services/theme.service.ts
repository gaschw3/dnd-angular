import { Injectable, computed, effect, signal } from '@angular/core';

import { loadGoogleFonts } from 'src/app/shared/helpers/google-fonts';
import { readString, writeString } from 'src/app/shared/helpers/storage';

const THEME_KEY = 'theme';
const PARTICLES_KEY = 'particles';
const DEFAULT_THEME = 'dark';

export interface ThemeDestination {
  id: string;
  label: string;
  // Google Fonts family behind the theme's --theme-header-font; left out when that's a system font
  font?: string;
}

export const THEME_DESTINATIONS: readonly ThemeDestination[] = [
  { id: 'dark', label: 'Aerth (Night)' },
  { id: 'light', label: 'Aerth (Day)' },
  { id: 'greek', label: 'Arkhos', font: 'Mate+SC' },
  { id: 'ice', label: 'Seven Cities', font: 'Metamorphous' },
  { id: 'rainbow', label: 'Shizomi', font: 'Monoton' },
  { id: 'royal', label: 'Aldovia', font: 'UnifrakturCook:wght@700' },
  { id: 'end', label: 'Worldbreaker', font: 'Iceberg' },
  { id: 'forest', label: 'Hidden Vale', font: 'Fondamento' },
  { id: 'stars', label: 'Sea of Stars', font: 'Cinzel:wght@400..700' },
  { id: 'axiom', label: 'Axiom', font: 'Share+Tech+Mono' }
];

function readInitialTheme(): string {
  const saved = readString(THEME_KEY);
  return saved && THEME_DESTINATIONS.some(dest => dest.id === saved) ? saved : DEFAULT_THEME;
}

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  readonly destinations = THEME_DESTINATIONS;
  readonly theme = signal(readInitialTheme());
  readonly particles = signal(readString(PARTICLES_KEY) === 'true');
  // Aldovia's gold navbar and Arkhos's clay one take dark text and a dark menu icon
  readonly lightNavbar = computed(() => this.theme() === 'royal' || this.theme() === 'greek');
  readonly hasParticles = computed(() => this.theme() !== 'dark' && this.theme() !== 'light');
  // whether pages paint themselves in as they open (Arkhos's Occultum); set by the first navigation with Occultum on
  readonly paintPages = signal(false);

  constructor() {
    // fetch a theme's heading font the first time it's on; headings use the fallback font until then, or if it fails
    effect(() => {
      const font = this.destinations.find(dest => dest.id === this.theme())?.font;
      if (font) {
        loadGoogleFonts([font]).subscribe({ error: () => undefined });
      }
    });
  }

  setTheme(theme: string): void {
    this.theme.set(theme);
    writeString(THEME_KEY, theme);
  }

  shuffleTheme(): void {
    const others = this.destinations.filter(dest => dest.id !== this.theme());
    if (!others.length) {
      return;
    }
    this.setTheme(others[Math.floor(Math.random() * others.length)].id);
  }

  setParticles(enabled: boolean): void {
    this.particles.set(enabled);
    this.paintPages.set(false);
    writeString(PARTICLES_KEY, String(enabled));
  }
}
