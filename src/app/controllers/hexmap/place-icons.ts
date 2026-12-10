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
  faSailboat,
  faShieldHalved,
  faSkull,
  faSynagogue,
  faTowerObservation,
  faTrailer,
  faTree,
  faVihara,
  faWater
} from '@fortawesome/free-solid-svg-icons';
import { faFortAwesome } from '@fortawesome/free-brands-svg-icons';

import { MapLabelKind, MapPlaceType } from 'src/app/models/map-location';

// the icon on each type of place's pin, in search results, and on the place card
export const PLACE_ICONS: Record<MapPlaceType, IconDefinition> = {
  capital: faCrown,
  city: faFortAwesome,
  town: faHouseChimney,
  village: faHouse,
  fort: faShieldHalved,
  manor: faSynagogue,
  temple: faPlaceOfWorship,
  monastery: faVihara,
  ruins: faMonument,
  dungeon: faDungeon,
  camp: faCampground,
  lair: faSkull,
  tower: faTowerObservation,
  dam: faBridgeWater,
  mountain: faMountain,
  forest: faTree,
  ship: faSailboat,
  caravan: faTrailer,
  landmark: faLocationDot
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
