import { MapRegion } from 'src/app/models/map-location';
import { NATIVE_ZOOM } from './map-config';

// Calibrated to roughly Earth's circumference (8192 px * 3 = 24,576 mi vs. Earth's 24,901 mi),
// putting Denari ([1351.9,1536]->[1363.9,1523.4], 17.4 px = 52 mi) at ~1 day of mounted travel.
export const WORLD_MILES_PER_PX = 3;
// Hidden Vale uses its own mouse-scale projection: [2760.38,1305.55]->[2759.1,1307.23] (2.1 px = 4.2 mi) = ~2 days mouse-walk,
// and the full vale (~30 px tall) = ~1 month of mouse-walking.
export const MOUSEFOLK_MILES_PER_PX = 2;

export type TravelScale = 'standard' | 'mousefolk';

// Region id in regions.json that uses mousefolk travel scale by default
export const MOUSEFOLK_REGION_ID = 'vale';

export interface TravelEstimate {
  label: string;
  detail: string;
  duration: string;
  emphasis?: boolean;
}

export interface ScaleBarState {
  widthPx: number;
  distanceLabel: string;
  travelLabel: string;
  scale: TravelScale;
}

// 5e overland paces (miles per day); mousefolk calibrated so [2760.38,1305.55]->[2759.1,1307.23] (~2.1 px / 4.2 mi) = ~2 days
const STANDARD_RATES = {
  slow: 18,
  normal: 24,
  fast: 30,
  mounted: 48,
  ship: 72
} as const;

const MOUSEFOLK_RATES = {
  slow: 1.5,
  normal: 2,
  fast: 2.5
} as const;

const NICE_MILES = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

export function milesPerPxForScale(scale: TravelScale): number {
  return scale === 'mousefolk' ? MOUSEFOLK_MILES_PER_PX : WORLD_MILES_PER_PX;
}

export function worldPxToMiles(worldPx: number, scale: TravelScale = 'standard'): number {
  return worldPx * milesPerPxForScale(scale);
}

export function pointInRegion(x: number, y: number, region: MapRegion | undefined): boolean {
  if (!region?.bounds) {
    return false;
  }
  const [[left, top], [right, bottom]] = region.bounds;
  return x >= left && x <= right && y >= top && y <= bottom;
}

export function isMousefolkPoint(x: number, y: number, regions: readonly MapRegion[]): boolean {
  const vale = regions.find(region => region.id === MOUSEFOLK_REGION_ID);
  return pointInRegion(x, y, vale);
}

// switches the scale bar to mousefolk mode when zoomed into Hidden Vale
export function scaleForViewport(x: number, y: number, zoom: number, regions: readonly MapRegion[]): TravelScale {
  const vale = regions.find(region => region.id === MOUSEFOLK_REGION_ID);
  if (vale && zoom >= (vale.minZoom ?? 7) && pointInRegion(x, y, vale)) {
    return 'mousefolk';
  }
  return 'standard';
}

export function formatDistance(miles: number): string {
  if (miles < 0.25) {
    const feet = Math.round((miles * 5280) / 50) * 50;
    return `${Math.max(50, feet).toLocaleString()} ft`;
  }
  if (miles < 10) {
    const rounded = Math.round(miles * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} mi`;
  }
  return `${Math.round(miles).toLocaleString()} mi`;
}

export function formatDuration(miles: number, milesPerDay: number, hoursPerDay = 8): string {
  if (miles <= 0) {
    return '0 hrs';
  }
  const days = miles / milesPerDay;
  if (days < 1) {
    const hours = days * hoursPerDay;
    if (hours < 0.5) {
      const mins = Math.max(5, Math.round((hours * 60) / 5) * 5);
      return `${mins} min`;
    }
    if (hours < 1) {
      return '< 1 hr';
    }
    const rounded = Math.round(hours * 2) / 2;
    return `${rounded} ${rounded === 1 ? 'hr' : 'hrs'}`;
  }
  if (days < 3) {
    const rounded = Math.round(days * 10) / 10;
    const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return `${label} ${rounded === 1 ? 'day' : 'days'}`;
  }
  return `${Math.round(days).toLocaleString()} days`;
}

export function computeScaleBar(
  zoom: number,
  scale: TravelScale,
  nativeZoom = NATIVE_ZOOM,
  milesPerPx = milesPerPxForScale(scale),
  maxWidthPx = 140
): ScaleBarState {
  const milesPerScreenPx = 2 ** (nativeZoom - zoom) * milesPerPx;
  const maxMiles = maxWidthPx * milesPerScreenPx;
  let stepMiles = NICE_MILES[0];
  for (const candidate of NICE_MILES) {
    if (candidate <= maxMiles) {
      stepMiles = candidate;
    } else {
      break;
    }
  }
  const widthPx = Math.max(36, Math.min(maxWidthPx, Math.round(stepMiles / milesPerScreenPx)));
  const dailyRate = scale === 'mousefolk' ? MOUSEFOLK_RATES.normal : STANDARD_RATES.normal;
  const modeSuffix = scale === 'mousefolk' ? 'mouse-walk' : 'on foot';
  return {
    widthPx,
    distanceLabel: formatDistance(stepMiles),
    travelLabel: `${formatDuration(stepMiles, dailyRate)} ${modeSuffix}`,
    scale
  };
}

export function travelEstimates(miles: number, scale: TravelScale): TravelEstimate[] {
  if (scale === 'mousefolk') {
    return [
      { label: 'Slow', detail: '1.5 mi/d', duration: formatDuration(miles, MOUSEFOLK_RATES.slow) },
      { label: 'Mouse-walk', detail: '2 mi/d', duration: formatDuration(miles, MOUSEFOLK_RATES.normal), emphasis: true },
      { label: 'Fast', detail: '2.5 mi/d', duration: formatDuration(miles, MOUSEFOLK_RATES.fast) }
    ];
  }
  return [
    { label: 'Slow foot', detail: '18 mi/d', duration: formatDuration(miles, STANDARD_RATES.slow) },
    { label: 'Normal foot', detail: '24 mi/d', duration: formatDuration(miles, STANDARD_RATES.normal), emphasis: true },
    { label: 'Fast foot', detail: '30 mi/d', duration: formatDuration(miles, STANDARD_RATES.fast) },
    { label: 'Mounted', detail: '48 mi/d', duration: formatDuration(miles, STANDARD_RATES.mounted) },
    { label: 'Sailing ship', detail: '72 mi/d', duration: formatDuration(miles, STANDARD_RATES.ship, 24) }
  ];
}
