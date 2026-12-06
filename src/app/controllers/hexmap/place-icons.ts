import {
  IconDefinition,
  faBridgeWater,
  faCampground,
  faCompass,
  faCrown,
  faDungeon,
  faEarthAmericas,
  faFlag,
  faHouse,
  faHouseChimney,
  faLocationDot,
  faMonument,
  faMountain,
  faPlaceOfWorship,
  faShieldHalved,
  faSkull,
  faSynagogue,
  faTowerObservation,
  faTree,
  faVihara,
  faWater
} from '@fortawesome/free-solid-svg-icons';
import { faFortAwesome } from '@fortawesome/free-brands-svg-icons';

import { MapLabelKind, MapPlaceType } from 'src/app/models/map-location';

// the icon on each type of place's pin, and its name in the search results
export const PLACE_TYPES: Record<MapPlaceType, { icon: IconDefinition; label: string }> = {
  capital: { icon: faCrown, label: 'Capital' },
  city: { icon: faFortAwesome, label: 'City' },
  town: { icon: faHouseChimney, label: 'Town' },
  village: { icon: faHouse, label: 'Village' },
  fort: { icon: faShieldHalved, label: 'Fort' },
  manor: { icon: faSynagogue, label: 'Manor' },
  temple: { icon: faPlaceOfWorship, label: 'Temple' },
  monastery: { icon: faVihara, label: 'Monastery' },
  ruins: { icon: faMonument, label: 'Ruins' },
  dungeon: { icon: faDungeon, label: 'Dungeon' },
  camp: { icon: faCampground, label: 'Camp' },
  lair: { icon: faSkull, label: 'Lair' },
  tower: { icon: faTowerObservation, label: 'Tower' },
  dam: { icon: faBridgeWater, label: 'Dam' },
  mountain: { icon: faMountain, label: 'Mountain' },
  forest: { icon: faTree, label: 'Forest' },
  landmark: { icon: faLocationDot, label: 'Landmark' }
};

// icons for painted map labels in search results and the place card
export const LABEL_ICONS: Record<MapLabelKind, IconDefinition> = {
  continent: faEarthAmericas,
  country: faFlag,
  region: faCompass,
  water: faWater,
  mountains: faMountain,
  forest: faTree
};

// a FontAwesome icon as a bare SVG element, for map pins Leaflet builds outside Angular
export function iconSvg({ icon: [width, height, , , path] }: IconDefinition): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of Array.isArray(path) ? path : [path]) {
    const element = document.createElementNS(ns, 'path');
    element.setAttribute('d', d);
    element.setAttribute('fill', 'currentColor');
    svg.append(element);
  }
  return svg;
}
