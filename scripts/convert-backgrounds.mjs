#!/usr/bin/env node
/**
 * Converts raw 5etools background.json into src/assets/data/2026/backgrounds.json
 * matching the Background model (src/app/models/background.ts) and Character Builder expectations.
 *
 * Keeps 2024-rules (edition: "one") backgrounds by default, drops _copy & Plane Shift,
 * and carries forward custom `info`, `image`, and campaign-only backgrounds from
 * src/assets/data/2024/background-small.json (unless --no-merge is passed).
 *
 * Usage:
 *   node scripts/convert-backgrounds.mjs
 *   node scripts/convert-backgrounds.mjs --no-merge
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convertInlineTags,
  normalizeSource,
  selectLatestEntries,
  stripTagsToPlainText,
  titleCase,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_PATH = path.join(ROOT_DIR, 'data', 'raw-input', 'background.json');
const DEFAULT_FLUFF_PATH = path.join(ROOT_DIR, 'data', 'raw-input', 'fluff-background.json');
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'backgrounds.json');
const DEFAULT_LEGACY_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2024', 'background-small.json');
const IMG_BASE_URL = 'https://5e.tools/img/';

function extractFluffImage(fluff) {
  const img = fluff?.images?.find(i => i?.href?.path || i?.href?.url);
  if (!img) return '';
  if (img.href.type === 'external' && img.href.url) {
    return img.href.url;
  }
  if (img.href.path) {
    const cleanPath = String(img.href.path).replace(/^\/+/, '');
    return encodeURI(`${IMG_BASE_URL}${cleanPath}`);
  }
  return '';
}

function extractFluffInfo(fluff) {
  if (!Array.isArray(fluff?.entries) || fluff.entries.length === 0) return '';
  const parts = [];
  const collect = node => {
    if (typeof node === 'string') {
      const cleaned = stripTagsToPlainText(node).trim();
      if (cleaned) parts.push(cleaned);
    } else if (Array.isArray(node)) {
      node.forEach(collect);
    } else if (node && typeof node === 'object' && Array.isArray(node.entries)) {
      node.entries.forEach(collect);
    }
  };
  collect(fluff.entries);
  return parts.join('\n\n');
}

function findListItem(entries, pattern) {
  for (const entry of entries || []) {
    if (entry?.type === 'list' && Array.isArray(entry.items)) {
      const found = entry.items.find(
        item => typeof item?.name === 'string' && pattern.test(item.name)
      );
      if (found) return found;
    }
  }
  return undefined;
}

function itemEntryText(item) {
  if (!item) return '';
  if (typeof item.entry === 'string') return item.entry;
  if (Array.isArray(item.entries)) return item.entries.join(' ');
  return '';
}

function extractSkillSummary(rawBg, cleanedEntries) {
  const item = findListItem(cleanedEntries, /^skill proficienc/i);
  if (item) {
    return stripTagsToPlainText(itemEntryText(item)).replace(/\s+and\s+/gi, ', ').trim();
  }
  const prof = rawBg.skillProficiencies?.[0];
  if (!prof) return '';
  return Object.entries(prof)
    .filter(([, val]) => val === true)
    .map(([k]) => titleCase(k))
    .join(', ');
}

function extractToolSummary(rawBg, cleanedEntries) {
  const item = findListItem(cleanedEntries, /^tool proficienc/i);
  if (item) {
    return itemEntryText(item).trim();
  }
  const prof = rawBg.toolProficiencies?.[0];
  if (!prof) return '';
  return Object.entries(prof)
    .filter(([, val]) => val === true)
    .map(([k]) => `{@item ${titleCase(k)}}`)
    .join(', ');
}

function extractFeatSummary(rawBg, cleanedEntries) {
  const item = findListItem(cleanedEntries, /^feat:?$/i);
  if (item) {
    return itemEntryText(item).trim();
  }
  const featObj = rawBg.feats?.[0];
  if (!featObj) return '';
  const firstKey = Object.keys(featObj)[0];
  if (!firstKey || firstKey === 'any') return '';
  const rawName = firstKey.split('|')[0].split(';')[0].trim();
  return `{@feat ${titleCase(rawName)}}`;
}

function convertBackground(rawBg, fluffBg, legacyBg) {
  const cleanedEntries = transformEntries(rawBg.entries, { entryName: rawBg.name });

  const skill = extractSkillSummary(rawBg, cleanedEntries);
  const tool = extractToolSummary(rawBg, cleanedEntries);
  const feat = extractFeatSummary(rawBg, cleanedEntries);
  const image = legacyBg?.image || extractFluffImage(fluffBg);
  const info = legacyBg?.info || extractFluffInfo(fluffBg);

  const out = {
    name: rawBg.name,
    ...(image ? { image } : {}),
    source: normalizeSource(rawBg.source),
    ...(skill ? { skill } : {}),
    ...(tool ? { tool: convertInlineTags(tool) } : {}),
    ...(feat ? { feat: convertInlineTags(feat) } : {}),
    ...(info ? { info } : {}),
    // the raw list of ability scores, feat, equipment and so on becomes plain labelled lines
    entries: cleanedEntries.flatMap(entry => (entry?.type === 'list' ? entry.items : [entry]))
  };

  return out;
}

function main() {
  const args = process.argv.slice(2);
  const mergeLegacy = !args.includes('--no-merge');

  const raw = JSON.parse(fs.readFileSync(DEFAULT_IN_PATH, 'utf8'));
  const selected = selectLatestEntries(raw.background || [], { only2024: true });

  const fluffByKey = new Map();
  if (fs.existsSync(DEFAULT_FLUFF_PATH)) {
    const fluffRaw = JSON.parse(fs.readFileSync(DEFAULT_FLUFF_PATH, 'utf8'));
    for (const fl of fluffRaw.backgroundFluff || []) {
      if (fl?.name && fl?.source) {
        fluffByKey.set(`${fl.name}|${fl.source}`.toLowerCase(), fl);
      }
    }
  }

  const legacyByName = new Map();
  let legacyList = [];
  if (mergeLegacy && fs.existsSync(DEFAULT_LEGACY_PATH)) {
    legacyList = JSON.parse(fs.readFileSync(DEFAULT_LEGACY_PATH, 'utf8'));
    for (const bg of legacyList) {
      legacyByName.set(String(bg.name || '').toLowerCase(), bg);
    }
  }

  const seenNames = new Set();
  const converted = selected.map(bg => {
    seenNames.add(bg.name.toLowerCase());
    const fluff = fluffByKey.get(`${bg.name}|${bg.source}`.toLowerCase());
    return convertBackground(bg, fluff, legacyByName.get(bg.name.toLowerCase()));
  });

  // Carry over any custom/homebrew backgrounds from 2024/background-small.json not in raw input
  let carriedCustom = 0;
  if (mergeLegacy) {
    for (const legacyBg of legacyList) {
      if (!seenNames.has(String(legacyBg.name || '').toLowerCase())) {
        converted.push(legacyBg);
        carriedCustom++;
      }
    }
  }

  converted.sort((a, b) => a.name.localeCompare(b.name));

  fs.mkdirSync(path.dirname(DEFAULT_OUT_PATH), { recursive: true });
  fs.writeFileSync(DEFAULT_OUT_PATH, JSON.stringify(converted, null, 2) + '\n', 'utf8');

  console.log(
    `Converted backgrounds -> ${path.relative(ROOT_DIR, DEFAULT_OUT_PATH)}: ` +
      `${converted.length} total (${selected.length} from raw 2024+` +
      `${carriedCustom ? `, ${carriedCustom} custom carried from 2024` : ''})`
  );
}

main();
