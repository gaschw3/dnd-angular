#!/usr/bin/env node
/**
 * Converts raw 5etools conditionsdiseases.json into:
 *   - src/assets/data/2026/conditions.json (Conditions, Statuses, and Diseases)
 *
 * - Picks latest edition per category (2024+ over 2014, skipping reprinted legacy entries & Plane Shift)
 * - Preserves category in `type` ("condition" | "status" | "disease") and optional disease `subtype`
 * - The output is curated by hand afterwards, so an existing file is only overwritten with --force
 *
 * Usage:
 *   node scripts/convert-conditions.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  is2024Entry,
  isCuratedOutput,
  normalizeSource,
  selectLatestEntries,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_PATH = path.join(ROOT_DIR, 'scripts', 'raw-input', 'conditionsdiseases.json');
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'conditions.json');

function convertEntry(rawEntry, kind) {
  return {
    name: rawEntry.name,
    source: normalizeSource(rawEntry.source),
    ...(rawEntry.page !== undefined ? { page: rawEntry.page } : {}),
    type: kind,
    ...(rawEntry.type ? { subtype: rawEntry.type } : {}),
    edition: is2024Entry(rawEntry) ? '2024' : '2014',
    entries: transformEntries(rawEntry.entries, { entryName: rawEntry.name })
  };
}

function main() {
  if (isCuratedOutput(DEFAULT_OUT_PATH)) {
    return;
  }

  const raw = JSON.parse(fs.readFileSync(DEFAULT_IN_PATH, 'utf8'));

  const converted = [
    ...selectLatestEntries(raw.condition || []).map(e => convertEntry(e, 'condition')),
    ...selectLatestEntries(raw.status || []).map(e => convertEntry(e, 'status')),
    ...selectLatestEntries(raw.disease || []).map(e => convertEntry(e, 'disease'))
  ];

  converted.sort((a, b) => a.name.localeCompare(b.name));

  fs.mkdirSync(path.dirname(DEFAULT_OUT_PATH), { recursive: true });
  fs.writeFileSync(DEFAULT_OUT_PATH, JSON.stringify(converted, null, 2) + '\n', 'utf8');

  const counts = converted.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1;
    return acc;
  }, {});

  console.log(
    `Converted conditions -> ${path.relative(ROOT_DIR, DEFAULT_OUT_PATH)}: ` +
      `${converted.length} total (${JSON.stringify(counts)})`
  );
}

main();
