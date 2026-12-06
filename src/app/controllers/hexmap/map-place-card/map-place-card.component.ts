import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { faCheck, faCrosshairs, faLink, faMap, faXmark } from '@fortawesome/free-solid-svg-icons';

import { mapEntryId } from 'src/app/models/map-location';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { MAP_ROOT, MapLocal } from '../map-config';
import { SearchableLocation } from '../map-search';

const NEARBY_LIMIT = 4;
const REGION_PLACES_LIMIT = 8;
const COPIED_MS = 1800;

// the card for the selected label or place: its region, its own local map if it has one, and places around it
@Component({
  imports: [IconComponent],
  selector: 'app-map-place-card',
  templateUrl: './map-place-card.component.html',
  styleUrls: ['./map-place-card.component.scss'],
  host: { role: 'complementary', '[attr.aria-label]': 'location().name' }
})
export class MapPlaceCardComponent {
  readonly faCheck = faCheck;
  readonly faCrosshairs = faCrosshairs;
  readonly faLink = faLink;
  readonly faMap = faMap;
  readonly faXmark = faXmark;

  readonly location = input.required<SearchableLocation>();
  readonly locations = input.required<SearchableLocation[]>();
  readonly locals = input.required<ReadonlyMap<string, MapLocal>>();

  // centering on the place itself, or moving to another one in the card
  readonly goTo = output<SearchableLocation>();
  readonly openLocal = output<string>();
  readonly dismiss = output<void>();

  // tied to the place, so moving to another one resets the copied tick
  private readonly copiedId = signal<string | null>(null);
  readonly linkCopied = computed(() => this.copiedId() === this.location().id);
  private copiedTimer?: ReturnType<typeof setTimeout>;

  // clickable parent region in the subtitle, when the region itself is a map entry
  readonly parentRegion = computed(() => {
    const loc = this.location();
    if (loc.region === loc.name) {
      return null;
    }
    const parentId = mapEntryId(loc.region);
    return this.locations().find(entry => entry.id === parentId && entry.id !== loc.id) ?? null;
  });

  // thumbnail and CTA when a world-map place has its own standalone town/city/dungeon map
  readonly localMap = computed(() => {
    const loc = this.location();
    const local = loc.mapId ? undefined : this.locals().get(loc.id);
    if (!local) {
      return null;
    }
    const placeCount = this.locations().filter(entry => entry.mapId === local.id && entry.isPlace).length;
    return { local, thumbUrl: `${MAP_ROOT}/locals/${local.id}/thumb.webp`, placeCount };
  });

  // places inside a selected country/region, or nearest places on the same map around a selected pin
  readonly related = computed<{ heading: string; items: SearchableLocation[] } | null>(() => {
    const loc = this.location();
    const places = this.locations().filter(entry => entry.isPlace && entry.id !== loc.id && entry.mapId === loc.mapId);
    if (!loc.isPlace) {
      const inside = places.filter(entry => entry.region === loc.name).slice(0, REGION_PLACES_LIMIT);
      if (inside.length > 0) {
        return { heading: `Places in ${loc.name}`, items: inside };
      }
    }
    const nearby = places
      .map(entry => ({ entry, dist: Math.hypot(entry.x - loc.x, entry.y - loc.y) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, NEARBY_LIMIT)
      .map(({ entry }) => entry);
    return nearby.length > 0 ? { heading: 'Nearby', items: nearby } : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
  }

  // the address bar already links to the selected place
  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.copiedId.set(this.location().id);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copiedId.set(null), COPIED_MS);
    } catch {
      // clipboard API unavailable in non-secure contexts
    }
  }
}
