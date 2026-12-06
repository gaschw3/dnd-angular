#!/usr/bin/env node
/**
 * Converts raw 5etools variantrules.json into:
 *   - src/assets/data/2026/rules.json (2024 Core Rules Glossary + Optional/Variant rules)
 *
 * - Picks latest edition (2024+ over 2014, skipping reprinted legacy entries & Plane Shift)
 * - Resolves classic-vs-classic duplicates by preferring newer supplements (e.g. XGE/TCE over PHB/DMG/ESK)
 *   and skipping entries reprinted by another included rule
 * - The output is curated by hand afterwards, so an existing file is only overwritten with --force
 *
 * Usage:
 *   node scripts/convert-rules.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCLUDED_SOURCES,
  is2024Entry,
  isCuratedOutput,
  normalizeSource,
  selectLatestEntries,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_PATH = path.join(ROOT_DIR, 'scripts', 'raw-input', 'variantrules.json');
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'rules.json');

// Higher priority wins when two classic entries share the exact same name
const CLASSIC_SOURCE_PRIORITY = {
  TCE: 5,
  VRGR: 4,
  XGE: 4,
  VGM: 3,
  DMG: 2,
  MM: 2,
  PHB: 1,
  ESK: 0
};

function dedupeClassicRules(rawEntries) {
  const real = rawEntries.filter(e => !e._copy && !EXCLUDED_SOURCES.has(e.source));
  const includedKeys = new Set(real.map(e => `${e.name}|${e.source}`.toLowerCase()));

  // Drop classic entries superseded by another classic entry present in the same file (e.g. DMG Carousing -> XGE)
  const withoutClassicReprints = real.filter(entry => {
    if (is2024Entry(entry) || !Array.isArray(entry.reprintedAs)) {
      return true;
    }
    return !entry.reprintedAs.some(rep => {
      const uid = (typeof rep === 'string' ? rep : rep?.uid || '').toLowerCase();
      return uid !== `${entry.name}|${entry.source}`.toLowerCase() && includedKeys.has(uid);
    });
  });

  // Order classic entries by source priority so selectLatestEntries keeps the newer/fuller version
  const prioritized = [...withoutClassicReprints].sort((a, b) => {
    const pa = CLASSIC_SOURCE_PRIORITY[a.source] ?? 1;
    const pb = CLASSIC_SOURCE_PRIORITY[b.source] ?? 1;
    return pb - pa;
  });

  return selectLatestEntries(prioritized);
}

function convertRule(rawRule) {
  return {
    name: rawRule.name,
    source: normalizeSource(rawRule.source),
    ...(rawRule.page !== undefined ? { page: rawRule.page } : {}),
    // the app only knows C/O/V/VO; untyped rules are treated as Optional
    ruleType: rawRule.ruleType || 'O',
    edition: is2024Entry(rawRule) ? '2024' : '2014',
    entries: transformEntries(rawRule.entries, { entryName: rawRule.name })
  };
}

function main() {
  if (isCuratedOutput(DEFAULT_OUT_PATH)) {
    return;
  }

  const raw = JSON.parse(fs.readFileSync(DEFAULT_IN_PATH, 'utf8'));
  const selected = dedupeClassicRules(raw.variantrule || []);
  const converted = selected.map(convertRule);

  converted.sort((a, b) => a.name.localeCompare(b.name));

  fs.mkdirSync(path.dirname(DEFAULT_OUT_PATH), { recursive: true });
  fs.writeFileSync(DEFAULT_OUT_PATH, JSON.stringify(converted, null, 2) + '\n', 'utf8');

  const counts = converted.reduce((acc, item) => {
    acc[item.ruleType] = (acc[item.ruleType] || 0) + 1;
    return acc;
  }, {});

  console.log(
    `Converted rules -> ${path.relative(ROOT_DIR, DEFAULT_OUT_PATH)}: ` +
      `${converted.length} total (${JSON.stringify(counts)})`
  );
}

main();
