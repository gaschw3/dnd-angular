import * as L from 'leaflet';

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';
import { toLatLng, toLatLngBounds } from './map-geo';
import { Place } from './map-labels';

const SVG_NS = 'http://www.w3.org/2000/svg';

// world-pixel diameter of the Eternal Storm cyclone graphic and the zoom where it fades in
const CYCLONE_SIZE_PX = 22;
const CYCLONE_MIN_ZOOM = 5.5;
const EFFECT_VIEW_PAD = 0.25;

const LIGHTNING_DELAY_MS: [number, number] = [6_500, 15_000];
const LIGHTNING_DURATION_MS = 620;
const RADIANT_DELAY_MS: [number, number] = [5_500, 14_500];
const RADIANT_DURATION_MS = 1_850;
const GLINT_MS = 650;

export interface MapEffectsHandle {
  sync: () => void;
  destroy: () => void;
}

// Wai'ta Mala's apparitions emerge after dusk (8 PM to 6 AM local time)
export function isNighttime(now = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 20 || hour < 6;
}

export function randomDelay([minMs, maxMs]: [number, number], random = Math.random): number {
  return minMs + random() * (maxMs - minMs);
}

// ambient location effects on the world map (Rangu Kore's eternal storm, Rangu Towa's sudden squalls,
// Wai'ta Mala's dusk apparitions, Gloomspur's erratic radiant pulses); all cull when off-screen
export function bindMapEffects(
  map: L.Map,
  places: Place[],
  effectPane: string,
  destroyed: () => boolean
): MapEffectsHandle | undefined {
  const featured = places.filter(entry => entry.effect !== undefined);
  if (featured.length === 0) {
    return undefined;
  }

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const transient = new Set<L.Layer>();
  const cleanups: (() => void)[] = [];

  const later = (ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!destroyed()) {
        fn();
      }
    }, ms);
    timers.add(id);
    return id;
  };

  const spawnTransient = (marker: L.Marker, durationMs: number) => {
    marker.addTo(map);
    transient.add(marker);
    later(durationMs, () => {
      marker.remove();
      transient.delete(marker);
    });
  };

  const flashPinClass = (entry: Place, className: string, durationMs = GLINT_MS) => {
    const element = entry.marker.getElement();
    if (!element?.isConnected) {
      return;
    }
    element.classList.add(className);
    later(durationMs, () => element.classList.remove(className));
  };

  const syncers: (() => void)[] = [];

  for (const entry of featured) {
    switch (entry.effect) {
      case 'cyclone':
        syncers.push(setupCyclone(map, entry, cleanups));
        break;
      case 'lightning':
        syncers.push(setupPeriodicEffect(map, entry, LIGHTNING_DELAY_MS, later, () => {
          const { lat, lng } = entry.marker.getLatLng();
          // slight jitter around the settlement so squalls strike across the island
          const jitterX = (Math.random() - 0.5) * 3.5;
          const jitterY = (Math.random() - 0.5) * 3.5;
          const icon = L.divIcon({
            className: 'map-effect-lightning',
            html: lightningHtml(),
            iconSize: [0, 0]
          });
          spawnTransient(
            L.marker(toLatLng(lng + jitterX, lat + jitterY), { icon, interactive: false, keyboard: false, pane: effectPane }),
            LIGHTNING_DURATION_MS
          );
          flashPinClass(entry, 'map-place-lightning-glint');
        }));
        break;
      case 'spectral-night':
        syncers.push(setupSpectralNight(map, entry, effectPane, cleanups));
        break;
      case 'radiant-pulse':
        syncers.push(setupPeriodicEffect(map, entry, RADIANT_DELAY_MS, later, () => {
          const icon = L.divIcon({
            className: 'map-effect-radiant',
            html: '<div class="map-radiant-ring"></div><div class="map-radiant-core"></div>',
            iconSize: [0, 0]
          });
          spawnTransient(
            L.marker(entry.marker.getLatLng(), { icon, interactive: false, keyboard: false, pane: effectPane }),
            RADIANT_DURATION_MS
          );
          flashPinClass(entry, 'map-place-radiant-glint', 950);
        }));
        break;
    }
  }

  return {
    sync: () => {
      if (!destroyed()) {
        syncers.forEach(fn => fn());
      }
    },
    destroy: () => {
      timers.forEach(id => clearTimeout(id));
      timers.clear();
      transient.forEach(layer => layer.remove());
      transient.clear();
      cleanups.forEach(fn => fn());
    }
  };
}

function isPinVisible(entry: Place, map: L.Map): boolean {
  const element = entry.marker.getElement();
  return (
    Boolean(element?.isConnected) &&
    !element!.classList.contains('map-place-hidden') &&
    map.getBounds().pad(EFFECT_VIEW_PAD).contains(entry.marker.getLatLng())
  );
}

// schedules an erratic ambient burst only while the place is visible on screen
function setupPeriodicEffect(
  map: L.Map,
  entry: Place,
  delayRange: [number, number],
  later: (ms: number, fn: () => void) => ReturnType<typeof setTimeout>,
  trigger: () => void
): () => void {
  let scheduled = false;
  const scheduleNext = (initial = false) => {
    if (scheduled || prefersReducedMotion()) {
      return;
    }
    scheduled = true;
    // first pulse arrives a bit sooner after panning into view so observant players actually catch it
    const delay = initial ? randomDelay([2_000, delayRange[0]]) : randomDelay(delayRange);
    later(delay, () => {
      scheduled = false;
      if (!isPinVisible(entry, map)) {
        return;
      }
      if (!document.hidden) {
        trigger();
      }
      scheduleNext();
    });
  };
  return () => {
    if (isPinVisible(entry, map)) {
      scheduleNext(true);
    }
  };
}

// Rangu Kore: translucent swirling storm overlay scaled in world pixels
function setupCyclone(map: L.Map, entry: Place, cleanups: (() => void)[]): () => void {
  const { lat, lng } = entry.marker.getLatLng();
  const half = CYCLONE_SIZE_PX / 2;
  const bounds = toLatLngBounds([
    [lng - half, lat - half],
    [lng + half, lat + half]
  ]);
  const svg = buildCycloneSvg();
  const overlay = L.svgOverlay(svg, bounds, { interactive: false });
  let mounted = false;

  cleanups.push(() => {
    if (mounted) {
      overlay.remove();
      mounted = false;
    }
  });

  return () => {
    const show = map.getZoom() >= CYCLONE_MIN_ZOOM && map.getBounds().pad(EFFECT_VIEW_PAD).intersects(bounds);
    if (show && !mounted) {
      overlay.addTo(map);
      mounted = true;
      requestAnimationFrame(() => svg.classList.remove('map-effect-hidden'));
    } else if (!show && mounted) {
      svg.classList.add('map-effect-hidden');
      overlay.remove();
      mounted = false;
    }
  };
}

function buildCycloneSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-50 -50 100 100');
  svg.classList.add('map-effect-cyclone', 'map-effect-hidden');

  const group = document.createElementNS(SVG_NS, 'g');
  group.classList.add('map-effect-cyclone-spin');

  // outer spiral cloud arms + soft inner swirl + dark eye
  const paths: { d: string; stroke: string; width: number; opacity: number }[] = [
    { d: 'M 4 -8 C 22 -14, 38 -2, 34 18 C 31 32, 16 40, 2 38', stroke: '#d8f1ff', width: 4.5, opacity: 0.42 },
    { d: 'M -4 8 C -22 14, -38 2, -34 -18 C -31 -32, -16 -40, -2 -38', stroke: '#d8f1ff', width: 4.5, opacity: 0.42 },
    { d: 'M -7 -5 C -16 -22, -2 -34, 16 -30 C 28 -27, 36 -14, 34 -2', stroke: '#9fd6f4', width: 3.2, opacity: 0.34 },
    { d: 'M 7 5 C 16 22, 2 34, -16 30 C -28 27, -36 14, -34 2', stroke: '#9fd6f4', width: 3.2, opacity: 0.34 },
    { d: 'M 2 -14 C 14 -12, 18 0, 11 10', stroke: '#eef8ff', width: 2.2, opacity: 0.55 },
    { d: 'M -2 14 C -14 12, -18 0, -11 -10', stroke: '#eef8ff', width: 2.2, opacity: 0.55 }
  ];

  for (const spec of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', spec.d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', spec.stroke);
    path.setAttribute('stroke-width', String(spec.width));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('opacity', String(spec.opacity));
    group.append(path);
  }

  const eye = document.createElementNS(SVG_NS, 'circle');
  eye.setAttribute('r', '5.5');
  eye.setAttribute('fill', 'rgba(10, 32, 48, 0.38)');
  eye.setAttribute('stroke', 'rgba(220, 244, 255, 0.45)');
  eye.setAttribute('stroke-width', '1.4');
  group.append(eye);

  svg.append(group);
  return svg;
}

function lightningHtml(): string {
  return (
    '<div class="map-effect-lightning-flash"></div>' +
    '<svg viewBox="0 0 20 28" aria-hidden="true">' +
    '<path d="M12 1 L4 14 H10 L7 27 L17 12 H11 Z" fill="#f3fbff" stroke="#7dd4ff" stroke-width="1.2" stroke-linejoin="round" />' +
    '</svg>'
  );
}

// Wai'ta Mala: ghostly mist, drifting wisps, and steady tower flame after dusk
function setupSpectralNight(map: L.Map, entry: Place, effectPane: string, cleanups: (() => void)[]): () => void {
  const icon = L.divIcon({
    className: 'map-effect-spectral-aura',
    html:
      '<div class="map-spectral-mist"></div>' +
      '<div class="map-spectral-flame"></div>' +
      '<div class="map-spectral-wisp"></div>' +
      '<div class="map-spectral-wisp"></div>' +
      '<div class="map-spectral-wisp"></div>',
    iconSize: [0, 0]
  });
  const aura = L.marker(entry.marker.getLatLng(), { icon, interactive: false, keyboard: false, pane: effectPane });
  let auraMounted = false;

  cleanups.push(() => {
    if (auraMounted) {
      aura.remove();
      auraMounted = false;
    }
  });

  return () => {
    const night = isNighttime();
    const element = entry.marker.getElement();
    if (element?.isConnected) {
      element.classList.toggle('map-effect-spectral-active', night);
      element.classList.toggle('map-effect-spectral-day', !night);
    }
    const showAura = night && isPinVisible(entry, map);
    if (showAura && !auraMounted) {
      aura.addTo(map);
      auraMounted = true;
    } else if (!showAura && auraMounted) {
      aura.remove();
      auraMounted = false;
    }
  };
}
