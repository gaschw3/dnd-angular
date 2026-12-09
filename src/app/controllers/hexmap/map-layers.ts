import * as L from 'leaflet';
import { Observable } from 'rxjs';

import { TileSpan } from 'src/app/models/map-location';

// transparent fallback for empty tiles skipped by build-map-tiles.mjs
export const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

class RegionTileLayer extends L.TileLayer {
  constructor(
    urlTemplate: string,
    options: L.TileLayerOptions,
    private readonly index: Map<number, Map<number, [number, number][]>>
  ) {
    super(urlTemplate, options);
  }

  // coords.z is already the tile zoom, capped at maxNativeZoom; skip creating <img> nodes for empty tiles
  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const spans = this.index.get(coords.z)?.get(coords.y);
    if (!spans?.some(([start, end]) => coords.x >= start && coords.x <= end)) {
      const empty = document.createElement('div');
      queueMicrotask(() => done(undefined, empty));
      return empty;
    }
    return super.createTile(coords, done);
  }
}

// builds a regional tile layer that skips requests for transparent tiles omitted by build-map-tiles.mjs
export function regionTileLayer(
  urlTemplate: string,
  options: L.TileLayerOptions,
  tiles?: Record<string, TileSpan[]>
): L.TileLayer {
  if (!tiles) {
    return L.tileLayer(urlTemplate, options);
  }
  const index = new Map<number, Map<number, [number, number][]>>();
  for (const [zoomKey, spans] of Object.entries(tiles)) {
    const rows = new Map<number, [number, number][]>();
    for (const [row, start, end] of spans) {
      const list = rows.get(row);
      if (list) {
        list.push([start, end]);
      } else {
        rows.set(row, [[start, end]]);
      }
    }
    index.set(Number(zoomKey), rows);
  }
  return new RegionTileLayer(urlTemplate, options, index);
}

// Leaflet's overlay layers control with Show all / Hide all buttons when 2+ overlays exist
export function overlayLayersControl(map: L.Map, overlays: Record<string, L.LayerGroup>): L.Control.Layers {
  const control = L.control.layers(undefined, overlays, { collapsed: true }).addTo(map);
  const groups = Object.values(overlays);
  const list = control.getContainer()?.querySelector<HTMLElement>('.leaflet-control-layers-list');
  if (groups.length < 2 || !list) {
    return control;
  }

  const actions = document.createElement('div');
  actions.className = 'leaflet-control-layers-actions';

  const makeButton = (label: string, visible: boolean) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'leaflet-control-layers-action';
    button.textContent = label;
    button.addEventListener('click', () => {
      for (const group of groups) {
        const onMap = map.hasLayer(group);
        if (visible && !onMap) {
          map.addLayer(group);
        } else if (!visible && onMap) {
          map.removeLayer(group);
        }
      }
      syncButtons();
    });
    return button;
  };

  const syncButtons = () => {
    const shown = groups.filter(group => map.hasLayer(group)).length;
    showAll.disabled = shown === groups.length;
    hideAll.disabled = shown === 0;
  };

  const showAll = makeButton('Show all', true);
  const hideAll = makeButton('Hide all', false);
  actions.append(showAll, hideAll);
  list.prepend(actions);

  map.on('overlayadd overlayremove', syncButtons);
  syncButtons();

  const baseOnRemove = control.onRemove?.bind(control);
  control.onRemove = target => {
    target.off('overlayadd overlayremove', syncButtons);
    baseOnRemove?.(target);
  };

  return control;
}

// resolves once the stylesheet has loaded
export function loadStylesheet(href: string): Observable<void> {
  return new Observable<void>(subscriber => {
    const existing = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`);
    if (existing?.dataset['loaded']) {
      subscriber.next();
      subscriber.complete();
      return;
    }
    const link = existing ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    const onLoad = () => {
      link.dataset['loaded'] = 'true';
      subscriber.next();
      subscriber.complete();
    };
    const onError = () => {
      // remove the failed tag so a retry actually requests the stylesheet again
      link.remove();
      subscriber.error(new Error(`Failed to load stylesheet: ${href}`));
    };
    link.addEventListener('load', onLoad, { once: true });
    link.addEventListener('error', onError, { once: true });
    return () => {
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);
    };
  });
}
