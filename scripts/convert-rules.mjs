#!/usr/bin/env node
/**
 * Adds rules from raw 5etools variantrules.json and actions.json to:
 *   - src/assets/data/2026/rules.json (2024 Core Rules Glossary + Variant rules + 2024 actions)
 *
 * - Picks latest edition (2024+ over 2014, skipping reprinted legacy entries & Plane Shift)
 * - Resolves classic-vs-classic duplicates by preferring newer supplements (e.g. XGE/TCE over PHB/DMG/ESK)
 *   and skipping entries reprinted by another included rule
 * - rules.json is curated by hand, so rules already in it are never changed or removed
 * - known-rules.json lists every rule this script has seen. A known rule that isn't in rules.json was
 *   deleted on purpose and stays gone; only rules that aren't known yet are added
 * - To bring back a deleted rule, or redo one from the raw data, remove it from both files and run this again
 *
 * Usage:
 *   node scripts/convert-rules.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCLUDED_SOURCES,
  is2024Entry,
  normalizeSource,
  selectLatestEntries,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_PATH = path.join(ROOT_DIR, 'data', 'raw-input', 'variantrules.json');
const ACTIONS_IN_PATH = path.join(ROOT_DIR, 'data', 'raw-input', 'actions.json');
const KNOWN_PATH = path.join(__dirname, 'known-rules.json');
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
    // optional, variant and untyped rules are all just Variant in the app
    ruleType: rawRule.ruleType === 'C' || rawRule.ruleType === 'A' ? rawRule.ruleType : 'V',
    edition: is2024Entry(rawRule) ? '2024' : '2014',
    entries: transformEntries(rawRule.entries, { entryName: rawRule.name })
  };
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');

function main() {
  const actions = selectLatestEntries(readJson(ACTIONS_IN_PATH).action, { only2024: true });
  const converted = [
    ...dedupeClassicRules(readJson(DEFAULT_IN_PATH).variantrule || []),
    ...actions.map(action => ({ ...action, ruleType: 'A' }))
  ].map(convertRule);

  const rules = readJson(DEFAULT_OUT_PATH);
  const known = readJson(KNOWN_PATH);
  const current = new Set(rules.map(rule => rule.name));
  const handled = new Set([...current, ...known]);
  const added = converted.filter(rule => !handled.has(rule.name));

  // the curated file isn't strictly sorted, so slot new rules in without moving the others
  for (const rule of added) {
    const next = rules.findIndex(other => other.name.localeCompare(rule.name) > 0);
    rules.splice(next === -1 ? rules.length : next, 0, rule);
  }

  if (added.length) {
    writeJson(DEFAULT_OUT_PATH, rules);
  }
  const nowKnown = [...new Set([...known, ...converted.map(rule => rule.name)])].sort((a, b) => a.localeCompare(b));
  if (nowKnown.length !== known.length) {
    writeJson(KNOWN_PATH, nowKnown);
  }

  const deleted = converted.filter(rule => handled.has(rule.name) && !current.has(rule.name)).length;
  console.log(
    `${path.relative(ROOT_DIR, DEFAULT_OUT_PATH)}: kept ${current.size}, ` +
      `left out ${deleted} deleted, added ${added.length}${added.length ? `: ${added.map(rule => rule.name).join(', ')}` : ''}`
  );
}

main();
