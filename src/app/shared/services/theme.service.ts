import { Injectable, computed, signal } from '@angular/core';

import { readString, writeString } from 'src/app/shared/helpers/storage';

const THEME_KEY = 'theme';
const PARTICLES_KEY = 'particles';
const DEFAULT_THEME = 'dark';

export interface ThemeDestination {
  id: string;
  label: string;
}

export const THEME_DESTINATIONS: readonly ThemeDestination[] = [
  { id: 'dark', label: 'Aerth (Night)' },
  { id: 'light', label: 'Aerth (Day)' },
  { id: 'greek', label: 'Arkhos' },
  { id: 'ice', label: 'Seven Cities' },
  { id: 'rainbow', label: 'Shizomi' },
  { id: 'royal', label: 'Aldovia' },
  { id: 'end', label: 'Worldbreaker' },
  { id: 'forest', label: 'Hidden Vale' },
  { id: 'stars', label: 'Sea of Stars' },
  { id: 'axiom', label: 'Axiom' }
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
