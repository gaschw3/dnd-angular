#!/usr/bin/env node
/**
 * Builds the map imagery listed in scripts/map-sources.json into src/assets/map:
 *   - world/{z}/{y}/{x}.webp          256px tile pyramid of the world image, anchored top-left
 *   - regions/<id>/{z}/{y}/{x}.webp   each placed regional map, cut into tiles on the world's tile grid
 *                                     from the zoom it becomes visible to the zoom its detail runs out
 *   - regions/<id>/preview.webp       a small copy of every regional map, for the dev align tool
 *   - regions.json                    what the map page needs to show each region
 *   - locals/<id>/{z}/{y}/{x}.webp    standalone town/city/dungeon maps (> 4096px), or a single image.webp
 *   - locals/<id>/thumb.webp          small thumbnail for the place card preview
 *   - locals.json                     manifest of standalone local maps keyed by place id
 *
 * Map coordinates are world-image pixels. A region's `bounds` are its top-left and bottom-right corners
 * on the world image; regions without bounds yet only get a preview. Regions later in the list draw on
 * top of earlier ones, so list a sub-region after the region it sits in.
 *
 * Usage:
 *   node scripts/build-map-tiles.mjs [--force] [region-or-local-id ...]
 * Naming ids rebuilds only those; the rest keep their last build.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'assets', 'map');

// shared with src/app/controllers/hexmap/map-config.ts
const WORLD_SPEC_PATH = path.join(ROOT_DIR, 'src', 'app', 'controllers', 'hexmap', 'map-world.json');
const {
  worldWidth: WORLD_WIDTH,
  worldHeight: WORLD_HEIGHT,
  tileSize: TILE_SIZE,
  nativeZoom: NATIVE_ZOOM,
  maxZoom: MAX_ZOOM
} = JSON.parse(fs.readFileSync(WORLD_SPEC_PATH, 'utf8'));

// a region appears once it is this many screen pixels wide
const MIN_REGION_WIDTH = 50;
// regional maps fade to transparent over this many world pixels at each edge (at most a tenth of a
// tiny region), so small coastline differences against the map underneath blend instead of showing
// a seam; kept narrow so neighbouring regions don't leave a blurry band of world map between them
const EDGE_FADE = 2;
// a region may lose this much of its detail (as a power of two, so about 7%) rather than need
// a whole extra zoom level of tiles
const DETAIL_SLACK = 0.1;
// open sea in a regional map (water reaching its edge, so not lakes) stays solid this many world
// pixels out from the coast, then fades out over WATER_FADE more, so the world's ocean shows
// beyond instead of a rectangle of differently painted water
const WATER_KEEP = 1.5;
const WATER_FADE = 4;
// long side, in pixels, of the working copy the water mask is worked out on
const MASK_SIZE = 2048;
const PREVIEW_SIZE = 2048;
// local maps larger than this on their long side are cut into tiles; smaller ones ship as a single webp
const LOCAL_TILE_THRESHOLD = 4096;
const LOCAL_THUMB_WIDTH = 480;
const WEBP = { quality: 78, effort: 5 };
const TILE_CONCURRENCY = Math.min(8, Math.max(1, os.cpus().length));

const CACHE_PATH = path.join(OUT_DIR, '.build-cache.json');
const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyIds = new Set(args.filter(arg => !arg.startsWith('--')));

const WORLD_CONFIG = { TILE_SIZE, NATIVE_ZOOM, WEBP };
const REGION_CONFIG = { TILE_SIZE, NATIVE_ZOOM, MAX_ZOOM, MIN_REGION_WIDTH, EDGE_FADE, DETAIL_SLACK, WATER_KEEP, WATER_FADE, MASK_SIZE, PREVIEW_SIZE, WEBP };
const LOCAL_CONFIG = { TILE_SIZE, LOCAL_TILE_THRESHOLD, LOCAL_THUMB_WIDTH, WEBP };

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
  const skipWorld = onlyIds.size > 0 && cache.world && fs.existsSync(outDir);
  if ((!force && cache.world?.key === key && fs.existsSync(outDir)) || skipWorld) {
    console.log(`World unchanged, skipping`);
    return cache.world.size;
  }

  const image = sharp(input, { limitInputPixels: false });
  const { width, height } = await image.metadata();
  const nativeZoom = Math.ceil(Math.log2(Math.max(width, height) / TILE_SIZE));
  if (width !== WORLD_WIDTH || height !== WORLD_HEIGHT || nativeZoom !== NATIVE_ZOOM) {
    throw new Error(
      `World image is ${width}x${height} (native zoom ${nativeZoom}); update src/app/controllers/hexmap/map-world.json`
    );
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

// the teal of the painted sea, as opposed to land, ice, ink or shadow
function isWater(r, g, b) {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (max < 40 || range / max < 0.18) {
    return false;
  }
  let hue;
  if (max === r) {
    hue = ((g - b) / range) % 6;
  } else if (max === g) {
    hue = (b - r) / range + 2;
  } else {
    hue = (r - g) / range + 4;
  }
  hue = (hue * 60 + 360) % 360;
  return hue >= 165 && hue <= 215;
}

// distance in pixels from each open pixel to the nearest closed one (two-pass chamfer), in place
function distanceTransform(dist, width, height) {
  const diagonal = Math.SQRT2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - width] + 1);
        if (x > 0) d = Math.min(d, dist[i - width - 1] + diagonal);
        if (x < width - 1) d = Math.min(d, dist[i - width + 1] + diagonal);
      }
      dist[i] = d;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      let d = dist[i];
      if (x < width - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < height - 1) {
        d = Math.min(d, dist[i + width] + 1);
        if (x < width - 1) d = Math.min(d, dist[i + width + 1] + diagonal);
        if (x > 0) d = Math.min(d, dist[i + width - 1] + diagonal);
      }
      dist[i] = d;
    }
  }
}

// alpha mask (one byte per pixel) that fades out the region's open sea away from any coast;
// land on the world map underneath counts as coast too, so islands the regional map leaves out
// or moves stay covered rather than showing through as ghosts
async function waterMask(input, worldInput, bounds) {
  const [[left, top], [right, bottom]] = bounds;
  const worldWidth = right - left;
  const worldHeight = bottom - top;
  const perWorldPixel = MASK_SIZE / Math.max(worldWidth, worldHeight);
  const width = Math.max(1, Math.round(worldWidth * perWorldPixel));
  const height = Math.max(1, Math.round(worldHeight * perWorldPixel));
  const rgb = file => file.removeAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer();
  const region = await rgb(sharp(input, { limitInputPixels: false }));
  const under = await rgb(
    sharp(worldInput, { limitInputPixels: false }).extract({
      left: Math.floor(left),
      top: Math.floor(top),
      width: Math.ceil(right) - Math.floor(left),
      height: Math.ceil(bottom) - Math.floor(top)
    })
  );

  const size = width * height;
  const water = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    water[i] = isWater(region[i * 3], region[i * 3 + 1], region[i * 3 + 2]) ? 1 : 0;
  }
  // open sea is the water reachable from the region's edge
  const open = new Uint8Array(size);
  const stack = [];
  const visit = i => {
    if (water[i] && !open[i]) {
      open[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < size - width) visit(i + width);
  }

  const dist = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const sea = open[i] && isWater(under[i * 3], under[i * 3 + 1], under[i * 3 + 2]);
    dist[i] = sea ? Infinity : 0;
  }
  distanceTransform(dist, width, height);

  // tiny regions get a proportionally narrower coast band
  const limit = Math.min(worldWidth, worldHeight) / 10;
  const keep = Math.min(WATER_KEEP, limit) * perWorldPixel;
  const fade = Math.max(1, Math.min(WATER_FADE, limit) * perWorldPixel);
  const mask = Buffer.alloc(size);
  for (let i = 0; i < size; i++) {
    const t = Math.min(1, Math.max(0, (dist[i] - keep) / fade));
    mask[i] = Math.round(255 * (1 - t * t * (3 - 2 * t)));
  }
  return { mask, width, height };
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

// packs a sorted list of tile columns for one row into inclusive [row, colStart, colEnd] spans
function packRowSpans(row, cols) {
  const spans = [];
  let start = cols[0];
  let end = cols[0];
  for (let i = 1; i < cols.length; i++) {
    if (cols[i] === end + 1) {
      end = cols[i];
    } else {
      spans.push([row, start, end]);
      start = end = cols[i];
    }
  }
  spans.push([row, start, end]);
  return spans;
}

// builds the compact per-zoom tile coverage map from a region's output folder
function scanRegionTiles(outDir, minZoom, nativeZoom) {
  const tiles = {};
  for (let zoom = minZoom; zoom <= nativeZoom; zoom++) {
    const zoomDir = path.join(outDir, String(zoom));
    if (!fs.existsSync(zoomDir)) {
      continue;
    }
    const spans = [];
    const rows = fs
      .readdirSync(zoomDir)
      .map(Number)
      .filter(Number.isInteger)
      .sort((a, b) => a - b);
    for (const row of rows) {
      const cols = fs
        .readdirSync(path.join(zoomDir, String(row)))
        .filter(name => name.endsWith('.webp'))
        .map(name => Number(name.slice(0, -5)))
        .filter(Number.isInteger)
        .sort((a, b) => a - b);
      if (cols.length > 0) {
        spans.push(...packRowSpans(row, cols));
      }
    }
    if (spans.length > 0) {
      tiles[zoom] = spans;
    }
  }
  return tiles;
}

async function runPool(items, limit, worker) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        await worker(items[next++]);
      }
    })
  );
}

// renders the region at one zoom onto the world's tile grid and writes the tiles it covers
async function tileRegionAtZoom(input, bounds, water, zoom, outDir) {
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
  const waterAlpha = await sharp(water.mask, { raw: { width: water.width, height: water.height, channels: 1 } })
    .resize(width, height, { fit: 'fill' })
    .extractChannel(0)
    .raw()
    .toBuffer();
  for (let i = 0; i < width * height; i++) {
    region[i * 4 + 3] = Math.round((region[i * 4 + 3] * waterAlpha[i]) / 255);
  }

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

  const jobs = [];
  const spans = [];
  for (let row = 0; row < rows; row++) {
    const rowCols = [];
    const worldRow = firstRow + row;
    for (let column = 0; column < columns; column++) {
      const tileLeft = column * TILE_SIZE;
      const tileTop = row * TILE_SIZE;
      if (!hasVisiblePixels(canvas, canvasWidth, tileLeft, tileTop)) {
        continue;
      }
      const worldCol = firstColumn + column;
      rowCols.push(worldCol);
      jobs.push({ tileLeft, tileTop, worldRow, worldCol });
    }
    if (rowCols.length > 0) {
      fs.mkdirSync(path.join(outDir, String(zoom), String(worldRow)), { recursive: true });
      spans.push(...packRowSpans(worldRow, rowCols));
    }
  }

  await runPool(jobs, TILE_CONCURRENCY, ({ tileLeft, tileTop, worldRow, worldCol }) =>
    sharp(canvas, { raw: { width: canvasWidth, height: canvasHeight, channels: 4 } })
      .extract({ left: tileLeft, top: tileTop, width: TILE_SIZE, height: TILE_SIZE })
      .webp(WEBP)
      .toFile(path.join(outDir, String(zoom), String(worldRow), `${worldCol}.webp`))
  );
  return { written: jobs.length, spans };
}

async function buildRegion(id, { name, file, bounds }, world, cache) {
  const input = path.join(regionDir, file);
  const outDir = path.join(OUT_DIR, 'regions', id);
  const key = JSON.stringify({ name, file, bounds: bounds ?? null, stamp: fileStamp(input), world, worldStamp: fileStamp(path.join(sourceDir, sources.world)), config: REGION_CONFIG });
  const cached = cache.regions?.[id];
  const hasOutputs =
    fs.existsSync(path.join(outDir, 'preview.webp')) &&
    (!bounds || (cached?.manifest?.minZoom !== undefined && fs.existsSync(path.join(outDir, String(cached.manifest.minZoom)))));
  const skip = onlyIds.size > 0 && !onlyIds.has(id);
  if (cached && hasOutputs && (skip || (!force && cached.key === key))) {
    // backfill the tile coverage map from existing tiles without re-rendering
    if (bounds && !cached.manifest.tiles) {
      cached.manifest.tiles = scanRegionTiles(outDir, cached.manifest.minZoom, cached.manifest.nativeZoom);
    }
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

  const water = await waterMask(input, path.join(sourceDir, sources.world), bounds);
  let tileCount = 0;
  const tiles = {};
  for (let zoom = minZoom; zoom <= nativeZoom; zoom++) {
    const { written, spans } = await tileRegionAtZoom(input, bounds, water, zoom, outDir);
    tileCount += written;
    if (spans.length > 0) {
      tiles[zoom] = spans;
    }
  }
  const detail = Math.round((width / worldWidth) * 10) / 10;
  console.log(`Region ${id} ${width}x${height}, ${detail}x world detail: zoom ${minZoom}-${nativeZoom}, ${tileCount} tiles`);
  const manifest = { id, name, size: [width, height], bounds, minZoom, nativeZoom, tiles };
  cache.regions[id] = { key, manifest };
  return manifest;
}

async function buildRegions(world, cache) {
  cache.regions ??= {};
  const manifest = [];
  const knownIds = new Set(Object.keys(sources.regions));
  const localIds = new Set(Object.keys(sources.locals ?? {}));
  for (const id of onlyIds) {
    if (!knownIds.has(id) && !localIds.has(id)) {
      throw new Error(`Unknown region or local map "${id}" in scripts/map-sources.json`);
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
  fs.writeFileSync(path.join(OUT_DIR, 'regions.json'), JSON.stringify(manifest) + '\n');
}

async function buildLocal(id, { name, file, labelBacking }, cache) {
  const input = path.join(regionDir, file);
  const outDir = path.join(OUT_DIR, 'locals', id);
  const key = JSON.stringify({ name, file, labelBacking: !!labelBacking, stamp: fileStamp(input), config: LOCAL_CONFIG });
  const cached = cache.locals?.[id];
  // manifests from before every local map recorded its nativeZoom are rebuilt
  const hasOutputs =
    cached?.manifest?.nativeZoom !== undefined &&
    fs.existsSync(path.join(outDir, 'thumb.webp')) &&
    (cached.manifest.mode === 'image'
      ? fs.existsSync(path.join(outDir, 'image.webp'))
      : fs.existsSync(path.join(outDir, String(cached.manifest.nativeZoom))));
  const skip = onlyIds.size > 0 && !onlyIds.has(id);
  if (cached && hasOutputs && (skip || (!force && cached.key === key))) {
    console.log(`Local ${id} unchanged, skipping`);
    return cached.manifest;
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const image = sharp(input, { limitInputPixels: false });
  const { width, height } = await image.metadata();

  // the map page sizes its pixel CRS from this whether the map is tiled or a single image
  const nativeZoom = Math.ceil(Math.log2(Math.max(width, height) / TILE_SIZE));
  const manifest = { id, name, size: [width, height], mode: 'image', nativeZoom };
  if (labelBacking) {
    manifest.labelBacking = true;
  }

  if (Math.max(width, height) > LOCAL_TILE_THRESHOLD) {
    await sharp(input, { limitInputPixels: false })
      .ensureAlpha()
      .webp(WEBP)
      .tile({ size: TILE_SIZE, layout: 'google', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(outDir);
    fs.rmSync(path.join(OUT_DIR, 'locals', 'vips-properties.xml'), { force: true });
    manifest.mode = 'tiles';
    console.log(`Local ${id} ${width}x${height}: tiled zoom 0-${nativeZoom}`);
  } else {
    await sharp(input, { limitInputPixels: false }).webp(WEBP).toFile(path.join(outDir, 'image.webp'));
    console.log(`Local ${id} ${width}x${height}: single image`);
  }

  // thumbnail for the world-map place card preview (written after tiling so sharp never clears it)
  await sharp(input, { limitInputPixels: false })
    .resize(LOCAL_THUMB_WIDTH, LOCAL_THUMB_WIDTH, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(path.join(outDir, 'thumb.webp'));

  cache.locals[id] = { key, manifest };
  return manifest;
}

async function buildLocals(cache) {
  cache.locals ??= {};
  const locals = sources.locals ?? {};
  const manifest = [];
  const knownIds = new Set(Object.keys(locals));
  for (const [id, entry] of Object.entries(locals)) {
    manifest.push(await buildLocal(id, entry, cache));
  }
  const localsOutDir = path.join(OUT_DIR, 'locals');
  if (fs.existsSync(localsOutDir)) {
    for (const entry of fs.readdirSync(localsOutDir)) {
      if (!knownIds.has(entry)) {
        fs.rmSync(path.join(localsOutDir, entry), { recursive: true, force: true });
        delete cache.locals[entry];
      }
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'locals.json'), JSON.stringify(manifest) + '\n');
}

const cache = loadCache();
const world = await buildWorldTiles(cache);
await buildRegions(world, cache);
await buildLocals(cache);
saveCache(cache);
