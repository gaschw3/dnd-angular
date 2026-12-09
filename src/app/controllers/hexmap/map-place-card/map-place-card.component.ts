import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { faBookOpen, faCrosshairs, faMap, faXmark } from '@fortawesome/free-solid-svg-icons';

import { GazetteerEntry, hasMoreToRead } from 'src/app/models/gazetteer';
import { mapEntryId } from 'src/app/models/map-location';
import { GazetteerEntryComponent } from 'src/app/shared/gazetteer-entry/gazetteer-entry.component';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { MAP_ROOT, MapLocal } from '../map-config';
import { isNighttime } from '../map-effects';
import { SearchableLocation } from '../map-search';

const NEARBY_LIMIT = 4;
const REGION_PLACES_LIMIT = 8;

// the card for the selected label or place: its region, gazetteer lore, its own local map if it has one, and
// places around it; expanded, it becomes a wider reading panel with the full gazetteer entry
@Component({
  imports: [GazetteerEntryComponent, IconComponent],
  selector: 'app-map-place-card',
  templateUrl: './map-place-card.component.html',
  styleUrls: ['./map-place-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'complementary', '[attr.aria-label]': 'location().name', '[class.expanded]': 'expanded()' }
})
export class MapPlaceCardComponent {
  readonly faBookOpen = faBookOpen;
  readonly faCrosshairs = faCrosshairs;
  readonly faMap = faMap;
  readonly faXmark = faXmark;

  readonly location = input.required<SearchableLocation>();
  readonly locations = input.required<SearchableLocation[]>();
  readonly locals = input.required<ReadonlyMap<string, MapLocal>>();
  readonly gazetteer = input<ReadonlyMap<string, GazetteerEntry>>(new Map());
  readonly lore = input<GazetteerEntry>();
  // showing the full entry; the map decides, since it keeps the place clear of the wider panel
  readonly expanded = input(false);
  readonly expandedChange = output<boolean>();
  readonly hasMore = computed(() => hasMoreToRead(this.lore()));

  // centering on the place itself, or moving to another one in the card
  readonly goTo = output<SearchableLocation>();
  readonly openLocal = output<string>();
  readonly dismiss = output<void>();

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
    const places = this.locations().filter(
      entry => entry.isPlace && entry.searchable && entry.id !== loc.id && entry.mapId === loc.mapId
    );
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

  // subtle nighttime whisper for haunted/dusk-bound locations (e.g. Wai'ta Mala)
  readonly nightWhisper = computed(() =>
    this.location().effect === 'spectral-night' && isNighttime()
      ? 'Low tide — pale lights drift along the black sand tonight.'
      : null
  );

  readonly hasBody = computed(() => Boolean(this.lore() || this.nightWhisper() || this.localMap() || this.related()));

  hasLore(id: string): boolean {
    return hasMoreToRead(this.gazetteer().get(id));
  }
}
