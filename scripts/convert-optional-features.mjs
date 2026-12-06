#!/usr/bin/env node
/**
 * Converts raw 5etools optional-features.json (plus 2024 Fighting Style & Dragonmark feats from
 * raw-input/feats.json and custom BREW entries like EX/SP from 2024/otherFeatures.json)
 * into src/assets/data/2026/otherFeatures.json.
 *
 * - Picks latest edition (2024+ over 2014, skipping reprinted legacy entries & Plane Shift)
 * - Pulls 2024 Fighting Style feats (FS, FS:P, FS:R) from feats.json into featureType: ["FS"]
 * - Pulls Dragonmark feats (category "D" and EFA Greater/Potent Dragonmarks) into featureType: ["DM"]
 * - Drops obsolete 2014-only categories whose base feature was replaced (ED Elemental Disciplines,
 *   reprinted PB Pact Boons, RP Eberron Renown Perks)
 * - Normalizes featureType codes (MV:B -> MV, FS:F -> FS) and prerequisite fields for OtherFeature
 *
 * Usage:
 *   node scripts/convert-optional-features.mjs
 *   node scripts/convert-optional-features.mjs --no-merge
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCLUDED_SOURCES,
  is2024Entry,
  normalizeFeatureTypeCode,
  normalizeSource,
  selectLatestEntries,
  titleCase,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_OPT_IN = path.join(ROOT_DIR, 'scripts', 'raw-input', 'optional-features.json');
const DEFAULT_FEATS_IN = path.join(ROOT_DIR, 'scripts', 'raw-input', 'feats.json');
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'otherFeatures.json');
const DEFAULT_LEGACY_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2024', 'otherFeatures.json');

// Feature types to exclude (obsolete 2014 Four Elements disciplines & Eberron renown perks)
const EXCLUDED_FEATURE_TYPES = new Set(['ED', 'RP']);

function normalizeOptPrerequisite(rawPrereq) {
  if (!Array.isArray(rawPrereq) || rawPrereq.length === 0) return undefined;
  return rawPrereq
    .map(p => {
      const out = {};
      if (p.level !== undefined) {
        // Feats store prerequisite.level as a number (e.g. 4), while OtherFeature expects { level: 4 }
        out.level = typeof p.level === 'number' ? { level: p.level } : p.level;
      }
      if (p.pact !== undefined) {
        out.pact = p.pact;
      }
      if (p.spell !== undefined) {
        if (Array.isArray(p.spell)) {
          const cleaned = p.spell
            .map(s => {
              if (s && typeof s === 'object') {
                return (s.entrySummary || s.entry || '').trim();
              }
              const base = String(s).split('|')[0].replace(/#[a-z]+$/i, '').trim();
              return titleCase(base);
            })
            .filter(Boolean);
          if (cleaned.length > 0) {
            out.spell = cleaned.join(' or ');
          }
        } else if (p.spell && typeof p.spell === 'object') {
          out.spell = (p.spell.entrySummary || p.spell.entry || '').trim();
        } else {
          out.spell = String(p.spell);
        }
      }
      if (Array.isArray(p.item)) {
        out.item = p.item.map(i => titleCase(String(i).split('|')[0].trim()));
      }
      if (Array.isArray(p.feature)) {
        out.feature = p.feature;
      }
      if (Array.isArray(p.feat)) {
        const cleaned = p.feat.map(f => titleCase(String(f).split('|')[0].trim()));
        out.feature = [...(out.feature || []), ...cleaned];
      }
      if (Array.isArray(p.optionalfeature)) {
        const cleaned = p.optionalfeature.map(f => titleCase(String(f).split('|')[0].trim()));
        out.feature = [...(out.feature || []), ...cleaned];
      }
      if (Array.isArray(p.featCategory) && p.featCategory.includes('D')) {
        out.feature = [...(out.feature || []), 'Any Dragonmark'];
      }
      if (Array.isArray(p.ability)) {
        out.ability = p.ability;
      }
      if (p.otherSummary?.entry) {
        out.otherSummary = p.otherSummary.entry;
      } else if (typeof p.otherSummary === 'string') {
        out.otherSummary = p.otherSummary;
      }
      return out;
    })
    .filter(p => Object.keys(p).length > 0);
}

function normalizeFeatureTypes(rawTypes) {
  const codes = (rawTypes || [])
    .map(normalizeFeatureTypeCode)
    .filter(Boolean);
  return [...new Set(codes)];
}

function convertOptionalFeature(rawEntry, overrideTypes) {
  const featureType = overrideTypes || normalizeFeatureTypes(rawEntry.featureType);
  const prerequisite = normalizeOptPrerequisite(rawEntry.prerequisite);

  return {
    name: rawEntry.name,
    source: normalizeSource(rawEntry.source),
    ...(rawEntry.page !== undefined ? { page: rawEntry.page } : {}),
    edition: is2024Entry(rawEntry) ? '2024' : '2014',
    featureType,
    ...(prerequisite?.length ? { prerequisite } : {}),
    ...(rawEntry.consumes ? { consumes: rawEntry.consumes } : {}),
    entries: transformEntries(rawEntry.entries, { entryName: rawEntry.name })
  };
}

function main() {
  const args = process.argv.slice(2);
  const mergeLegacyBrew = !args.includes('--no-merge');

  const rawOpt = JSON.parse(fs.readFileSync(DEFAULT_OPT_IN, 'utf8')).optionalfeature || [];
  const rawFeats = fs.existsSync(DEFAULT_FEATS_IN)
    ? JSON.parse(fs.readFileSync(DEFAULT_FEATS_IN, 'utf8')).feat || []
    : [];

  // 1. Pull 2024 Fighting Style feats (category FS / FS:P / FS:R) and Dragonmark feats from feats.json
  const fsFeats2024 = rawFeats.filter(
    f => !f._copy && !EXCLUDED_SOURCES.has(f.source) && String(f.category || '').startsWith('FS')
  );
  const fsFeatNames = new Set(fsFeats2024.map(f => f.name.toLowerCase()));

  const dmFeats = rawFeats.filter(
    f =>
      !f._copy &&
      !EXCLUDED_SOURCES.has(f.source) &&
      (f.category === 'D' ||
        (f.source === 'EFA' && /^(Greater (Aberrant )?Mark|Potent Dragonmark)/i.test(f.name || '')))
  );

  // 2. Filter optional-features.json (drop excluded types, drop 2014 FS reprinted as 2024 feats)
  const filteredRawOpt = rawOpt.filter(entry => {
    const types = normalizeFeatureTypes(entry.featureType);
    if (types.length === 0 || types.every(t => EXCLUDED_FEATURE_TYPES.has(t))) {
      return false;
    }
    return true;
  });

  const selectedOpt = selectLatestEntries(filteredRawOpt, { extraSkipNames: fsFeatNames });

  // Build converted list
  const converted = [
    ...fsFeats2024.map(f => convertOptionalFeature(f, ['FS'])),
    ...dmFeats.map(f => convertOptionalFeature(f, ['DM'])),
    ...selectedOpt.map(o => convertOptionalFeature(o))
  ];

  // 3. Carry over custom BREW entries (e.g. EX Tactical Exploits, SP Scholarly Pursuits) from 2024/otherFeatures.json
  let carriedBrew = 0;
  if (mergeLegacyBrew && fs.existsSync(DEFAULT_LEGACY_PATH)) {
    const legacy = JSON.parse(fs.readFileSync(DEFAULT_LEGACY_PATH, 'utf8'));
    const existingKeys = new Set(
      converted.map(e => `${e.name.toLowerCase()}|${e.featureType[0] || ''}`)
    );
    for (const item of legacy) {
      if (item.source === 'BREW') {
        const key = `${String(item.name || '').toLowerCase()}|${item.featureType?.[0] || ''}`;
        if (!existingKeys.has(key)) {
          converted.push(item);
          existingKeys.add(key);
          carriedBrew++;
        }
      }
    }
  }

  converted.sort((a, b) => a.name.localeCompare(b.name));

  fs.mkdirSync(path.dirname(DEFAULT_OUT_PATH), { recursive: true });
  fs.writeFileSync(DEFAULT_OUT_PATH, JSON.stringify(converted, null, 2) + '\n', 'utf8');

  const counts = converted.reduce((acc, item) => {
    const t = item.featureType?.[0] || 'OTHER';
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});

  console.log(
    `Converted optional features -> ${path.relative(ROOT_DIR, DEFAULT_OUT_PATH)}: ` +
      `${converted.length} total (${JSON.stringify(counts)}, ${carriedBrew} BREW carried)`
  );
}

main();
