#!/usr/bin/env node
/**
 * Builds the map imagery listed in scripts/map-sources.json into src/assets/map:
 *   - world/{z}/{y}/{x}.webp          256px tile pyramid of the world image, anchored top-left
 *   - regions/<id>/{z}/{y}/{x}.webp   each placed regional map, cut into tiles on the world's tile grid
 *                                     from the zoom it becomes visible to the zoom its detail runs out
 *   - regions/<id>/preview.webp       a small copy of every regional map, for the dev align tool
 *   - regions.json                    what the map page needs to show each region
 *
 * Map coordinates are world-image pixels. A region's `bounds` are its top-left and bottom-right corners
 * on the world image; regions without bounds yet only get a preview. Regions later in the list draw on
 * top of earlier ones, so list a sub-region after the region it sits in.
 *
 * Usage:
 *   node scripts/build-map-tiles.mjs [--force] [region-id ...]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'assets', 'map');

// keep in step with src/app/controllers/hexmap/map-config.ts
const TILE_SIZE = 256;
const NATIVE_ZOOM = 5;
const MAX_ZOOM = 13;

// a region appears once it is this many screen pixels wide
const MIN_REGION_WIDTH = 50;
// regional maps fade to transparent over this many world pixels at each edge (at most a tenth of a
// tiny region), so small coastline differences against the map underneath blend instead of showing
// a seam; kept narrow so neighbouring regions don't leave a blurry band of world map between them
const EDGE_FADE = 2;
// a region may lose this much of its detail (as a power of two, so about 7%) rather than need
// a whole extra zoom level of tiles
const DETAIL_SLACK = 0.1;
const PREVIEW_SIZE = 2048;
const WEBP = { quality: 85 };

const CACHE_PATH = path.join(OUT_DIR, '.build-cache.json');
const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyRegions = new Set(args.filter(arg => !arg.startsWith('--')));

const WORLD_CONFIG = { TILE_SIZE, NATIVE_ZOOM, WEBP };
const REGION_CONFIG = { TILE_SIZE, NATIVE_ZOOM, MAX_ZOOM, MIN_REGION_WIDTH, EDGE_FADE, DETAIL_SLACK, PREVIEW_SIZE, WEBP };

const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'map-sources.json'), 'utf8'));
const sourceDir = path.resolve(ROOT_DIR, sources.sourceDir);
const regionDir = path.join(sourceDir, sources.regionDir);

function loadCache() {
  if (!fs.existsSync(CACHE_PATH)) {
    return { world: null, regions: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
  } catch {
    return { world: null, regions: {} };
  }
}

function saveCache(cache) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2) + '\n');
}

function fileStamp(filePath) {
  const stat = fs.statSync(filePath);
  return `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
}

async function buildWorldTiles(cache) {
  const input = path.join(sourceDir, sources.world);
  const outDir = path.join(OUT_DIR, 'world');
  const key = JSON.stringify({ file: sources.world, stamp: fileStamp(input), config: WORLD_CONFIG });
  const skipWorld = onlyRegions.size > 0 && cache.world && fs.existsSync(outDir);
  if ((!force && cache.world?.key === key && fs.existsSync(outDir)) || skipWorld) {
    console.log(`World unchanged, skipping`);
    return cache.world.size;
  }

  const image = sharp(input, { limitInputPixels: false });
  const { width, height } = await image.metadata();
  const nativeZoom = Math.ceil(Math.log2(Math.max(width, height) / TILE_SIZE));
  if (nativeZoom !== NATIVE_ZOOM) {
    throw new Error(`World image ${width}x${height} needs native zoom ${nativeZoom}; update NATIVE_ZOOM here and in map-config.ts`);
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  // google layout: {z}/{y}/{x}, padded to a power-of-two square with the image in the top-left;
  // the padding is transparent so it never shows as a white band when zoomed out
  await image
    .ensureAlpha()
    .webp(WEBP)
    .tile({ size: TILE_SIZE, layout: 'google', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toFile(outDir);
  // libvips leaves its metadata dump beside the output folder; the map doesn't use it
  fs.rmSync(path.join(OUT_DIR, 'vips-properties.xml'), { force: true });
  console.log(`World ${width}x${height} -> ${path.relative(ROOT_DIR, outDir)}`);
  cache.world = { key, size: { width, height } };
  return { width, height };
}

// multiplies the alpha of an RGBA buffer by a ramp that reaches zero at every edge over fade pixels
function fadeEdges(data, width, height, fade) {
  const ramp = (length, i) => Math.min(1, (Math.min(i, length - 1 - i) + 0.5) / Math.max(1, fade));
  const columns = Float32Array.from({ length: width }, (_, x) => ramp(width, x));
  for (let y = 0; y < height; y++) {
    const row = ramp(height, y);
    for (let x = 0; x < width; x++) {
      const alpha = (y * width + x) * 4 + 3;
      data[alpha] = Math.round(data[alpha] * row * columns[x]);
    }
  }
}

function hasVisiblePixels(data, stride, left, top) {
  for (let y = top; y < top + TILE_SIZE; y++) {
    for (let x = left; x < left + TILE_SIZE; x++) {
      if (data[(y * stride + x) * 4 + 3] !== 0) {
        return true;
      }
    }
  }
  return false;
}

// renders the region at one zoom onto the world's tile grid and writes the tiles it covers
async function tileRegionAtZoom(input, bounds, zoom, outDir) {
  const scale = 2 ** (zoom - NATIVE_ZOOM);
  const [[left, top], [right, bottom]] = bounds;
  const width = Math.max(1, Math.round((right - left) * scale));
  const height = Math.max(1, Math.round((bottom - top) * scale));
  const firstColumn = Math.floor((left * scale) / TILE_SIZE);
  const firstRow = Math.floor((top * scale) / TILE_SIZE);
  const offsetX = Math.round(left * scale - firstColumn * TILE_SIZE);
  const offsetY = Math.round(top * scale - firstRow * TILE_SIZE);
  const columns = Math.ceil((offsetX + width) / TILE_SIZE);
  const rows = Math.ceil((offsetY + height) / TILE_SIZE);

  const region = await sharp(input, { limitInputPixels: false })
    .ensureAlpha()
    .resize(width, height, { fit: 'fill' })
    .raw()
    .toBuffer();
  const fade = Math.min(EDGE_FADE, Math.min(right - left, bottom - top) / 10) * scale;
  fadeEdges(region, width, height, fade);

  const canvasWidth = columns * TILE_SIZE;
  const canvasHeight = rows * TILE_SIZE;
  const canvas = await sharp(region, { raw: { width, height, channels: 4 } })
    .extend({
      left: offsetX,
      top: offsetY,
      right: canvasWidth - offsetX - width,
      bottom: canvasHeight - offsetY - height,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .raw()
    .toBuffer();

  let written = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const tileLeft = column * TILE_SIZE;
      const tileTop = row * TILE_SIZE;
      if (!hasVisiblePixels(canvas, canvasWidth, tileLeft, tileTop)) {
        continue;
      }
      const dir = path.join(outDir, String(zoom), String(firstRow + row));
      fs.mkdirSync(dir, { recursive: true });
      await sharp(canvas, { raw: { width: canvasWidth, height: canvasHeight, channels: 4 } })
        .extract({ left: tileLeft, top: tileTop, width: TILE_SIZE, height: TILE_SIZE })
        .webp(WEBP)
        .toFile(path.join(dir, `${firstColumn + column}.webp`));
      written++;
    }
  }
  return written;
}

async function buildRegion(id, { name, file, bounds }, world, cache) {
  const input = path.join(regionDir, file);
  const outDir = path.join(OUT_DIR, 'regions', id);
  const key = JSON.stringify({ name, file, bounds: bounds ?? null, stamp: fileStamp(input), world, config: REGION_CONFIG });
  const cached = cache.regions?.[id];
  const hasOutputs =
    fs.existsSync(path.join(outDir, 'preview.webp')) &&
    (!bounds || (cached?.manifest?.minZoom !== undefined && fs.existsSync(path.join(outDir, String(cached.manifest.minZoom)))));
  const skip = onlyRegions.size > 0 && !onlyRegions.has(id);
  if (cached && hasOutputs && (skip || (!force && cached.key === key))) {
    console.log(`Region ${id} unchanged, skipping`);
    return cached.manifest;
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const { width, height } = await sharp(input, { limitInputPixels: false }).metadata();
  await sharp(input, { limitInputPixels: false })
    .resize(PREVIEW_SIZE, PREVIEW_SIZE, { fit: 'inside', withoutEnlargement: true })
    .webp(WEBP)
    .toFile(path.join(outDir, 'preview.webp'));

  if (!bounds) {
    console.log(`Region ${id} ${width}x${height}: no bounds yet, preview only`);
    const manifest = { id, name, size: [width, height] };
    cache.regions[id] = { key, manifest };
    return manifest;
  }

  const [[left, top], [right, bottom]] = bounds;
  if (!(left >= 0 && top >= 0 && right <= world.width && bottom <= world.height && right > left && bottom > top)) {
    throw new Error(`Region ${id} bounds ${JSON.stringify(bounds)} don't fit on the ${world.width}x${world.height} world image`);
  }
  const worldWidth = right - left;
  // the zoom where the region shows at full detail, capped at the map's deepest zoom
  const nativeZoom = Math.min(MAX_ZOOM, Math.ceil(NATIVE_ZOOM + Math.log2(width / worldWidth) - DETAIL_SLACK));
  const minZoom = Math.min(nativeZoom, Math.max(0, Math.ceil(NATIVE_ZOOM + Math.log2(MIN_REGION_WIDTH / worldWidth))));

  let tiles = 0;
  for (let zoom = minZoom; zoom <= nativeZoom; zoom++) {
    tiles += await tileRegionAtZoom(input, bounds, zoom, outDir);
  }
  const detail = Math.round((width / worldWidth) * 10) / 10;
  console.log(`Region ${id} ${width}x${height}, ${detail}x world detail: zoom ${minZoom}-${nativeZoom}, ${tiles} tiles`);
  const manifest = { id, name, size: [width, height], bounds, minZoom, nativeZoom };
  cache.regions[id] = { key, manifest };
  return manifest;
}

async function buildRegions(world, cache) {
  cache.regions ??= {};
  const manifest = [];
  const knownIds = new Set(Object.keys(sources.regions));
  for (const id of onlyRegions) {
    if (!knownIds.has(id)) {
      throw new Error(`Unknown region "${id}" in scripts/map-sources.json`);
    }
  }
  for (const [id, region] of Object.entries(sources.regions)) {
    manifest.push(await buildRegion(id, region, world, cache));
  }
  // remove tile folders for regions deleted from map-sources.json
  const regionsOutDir = path.join(OUT_DIR, 'regions');
  if (fs.existsSync(regionsOutDir)) {
    for (const entry of fs.readdirSync(regionsOutDir)) {
      if (!knownIds.has(entry)) {
        fs.rmSync(path.join(regionsOutDir, entry), { recursive: true, force: true });
        delete cache.regions[entry];
      }
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'regions.json'), JSON.stringify(manifest, null, 2) + '\n');
}

const cache = loadCache();
const world = await buildWorldTiles(cache);
await buildRegions(world, cache);
saveCache(cache);
