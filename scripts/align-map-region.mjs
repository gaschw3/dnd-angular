#!/usr/bin/env node
/**
 * Works out where a regional map sits on the world map, from places that appear on both.
 *
 * Give the pixel position of two or more points on the regional image (read them off in any image
 * editor), each paired with either a labelled place from src/assets/data/brew/mapLocations.json or a
 * world position (the map's dev click readout shows these). Prints the fitted bounds for
 * scripts/map-sources.json and how far off each point lands, in world pixels.
 *
 * For a region with nothing labelled, the map's dev-only align tool is usually quicker.
 *
 * Usage:
 *   node scripts/align-map-region.mjs <region-id> "<Place or worldX,worldY>=<x>,<y>" ...
 *   node scripts/align-map-region.mjs arkhos Pylea=380,304 Kydonia=864,1836 "4619.3,1612.8=1800,368"
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const LOCATIONS_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', 'brew', 'mapLocations.json');

// least-squares fit of v = scale * u + offset
function fitAxis(u, v) {
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const mu = mean(u);
  const mv = mean(v);
  let covariance = 0;
  let variance = 0;
  u.forEach((value, i) => {
    covariance += (value - mu) * (v[i] - mv);
    variance += (value - mu) ** 2;
  });
  const scale = covariance / variance;
  return { scale, offset: mv - scale * mu };
}

async function main() {
  const [regionId, ...pairs] = process.argv.slice(2);
  if (!regionId || pairs.length < 2) {
    console.error('Usage: node scripts/align-map-region.mjs <region-id> "<Place or worldX,worldY>=<x>,<y>" (at least two points)');
    process.exit(1);
  }

  const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'map-sources.json'), 'utf8'));
  const region = sources.regions[regionId];
  if (!region) {
    console.error(`No region "${regionId}" in scripts/map-sources.json`);
    process.exit(1);
  }
  const { width, height } = await sharp(path.join(ROOT_DIR, sources.sourceDir, sources.regionDir, region.file), {
    limitInputPixels: false
  }).metadata();

  // mapLocations.json groups labels and places by region (skip standalone local maps)
  const groups = Object.values(JSON.parse(fs.readFileSync(LOCATIONS_PATH, 'utf8')));
  const world = new Map();
  for (const group of groups) {
    if (group.map) {
      continue;
    }
    for (const [key, entries] of Object.entries(group)) {
      for (const entry of entries) {
        if (key === 'labels') {
          world.set(entry.name.replace(/\n/g, ' ').toLowerCase(), entry.path[Math.floor(entry.path.length / 2)]);
        } else {
          world.set(entry[0].toLowerCase(), [entry[1], entry[2]]);
        }
      }
    }
  }

  const points = pairs.map(pair => {
    const [name, coords] = pair.split('=');
    const [rx, ry] = coords.split(',').map(Number);
    const worldPoint = name.split(',').map(Number);
    const target = worldPoint.length === 2 && !worldPoint.some(Number.isNaN) ? worldPoint : world.get(name.trim().toLowerCase());
    if (!target || Number.isNaN(rx) || Number.isNaN(ry)) {
      console.error(`Can't use "${pair}": unknown place or bad coordinates`);
      process.exit(1);
    }
    return { name: name.trim(), rx, ry, x: target[0], y: target[1] };
  });

  // x and y are fitted separately so a map drawn slightly squashed still lines up
  const fx = fitAxis(points.map(p => p.rx), points.map(p => p.x));
  const fy = fitAxis(points.map(p => p.ry), points.map(p => p.y));
  const round = value => Math.round(value * 10) / 10;

  for (const p of points) {
    const dx = fx.scale * p.rx + fx.offset - p.x;
    const dy = fy.scale * p.ry + fy.offset - p.y;
    console.log(`${p.name.padEnd(20)} off by ${round(Math.hypot(dx, dy))} world px`);
  }
  console.log(`Detail: ${round(1 / fx.scale)}x the world map`);
  console.log(
    `"bounds": ${JSON.stringify([
      [round(fx.offset), round(fy.offset)],
      [round(fx.scale * width + fx.offset), round(fy.scale * height + fy.offset)]
    ])}`
  );
}

main();
