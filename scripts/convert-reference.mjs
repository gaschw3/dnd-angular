#!/usr/bin/env node
/**
 * Converts raw 5etools skills.json, senses.json and itemMastery.json into:
 *   - src/assets/data/2026/skills.json
 *   - src/assets/data/2026/senses.json
 *   - src/assets/data/2026/weaponMasteries.json
 *
 * The app shows these on the Rules page next to rules.json, so they share its shape.
 *
 * - Picks latest edition (2024+ over 2014, skipping reprinted legacy entries & Plane Shift)
 * - Lists the weapons with each mastery, read from the "Mastery: ..." entries in 2024/items.json
 * - The output is curated by hand afterwards, so existing files are only overwritten with --force
 *
 * Usage:
 *   node scripts/convert-reference.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ABILITY_NAMES,
  is2024Entry,
  isCuratedOutput,
  normalizeSource,
  selectLatestEntries,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const RAW_DIR = path.join(ROOT_DIR, 'data', 'raw-input');
const ITEMS_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2024', 'items.json');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026');

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function convertEntry(rawEntry, ruleType) {
  return {
    name: rawEntry.name,
    source: normalizeSource(rawEntry.source),
    ...(rawEntry.page !== undefined ? { page: rawEntry.page } : {}),
    ruleType,
    ...(rawEntry.ability ? { ability: ABILITY_NAMES[rawEntry.ability] } : {}),
    edition: is2024Entry(rawEntry) ? '2024' : '2014',
    entries: transformEntries(rawEntry.entries, { entryName: rawEntry.name })
  };
}

function weaponsByMastery() {
  const weapons = {};
  for (const item of readJson(ITEMS_PATH)) {
    if (item.hidden) {
      continue;
    }
    for (const entry of item.entries ?? []) {
      const mastery = /^Mastery: (.+)$/.exec(entry?.name ?? '')?.[1];
      if (mastery) {
        (weapons[mastery] ??= []).push(item.name);
      }
    }
  }
  return weapons;
}

function withWeapons(entry, weapons) {
  if (!weapons?.length) {
    return entry;
  }
  const links = [...weapons].sort((a, b) => a.localeCompare(b)).map(name => `{@item ${name}}`);
  return { ...entry, entries: [...entry.entries, `{@i Weapons:} ${links.join(', ')}`] };
}

function writeEntries(fileName, buildEntries) {
  const outPath = path.join(OUT_DIR, fileName);
  if (isCuratedOutput(outPath)) {
    return;
  }
  const entries = buildEntries().sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(outPath, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  console.log(`${path.relative(ROOT_DIR, outPath)}: ${entries.length} entries`);
}

function convertFile(inName, key, ruleType) {
  return selectLatestEntries(readJson(path.join(RAW_DIR, inName))[key]).map(entry => convertEntry(entry, ruleType));
}

function main() {
  writeEntries('skills.json', () => convertFile('skills.json', 'skill', 'SK'));
  writeEntries('senses.json', () => convertFile('senses.json', 'sense', 'SE'));
  writeEntries('weaponMasteries.json', () => {
    const weapons = weaponsByMastery();
    return convertFile('itemMastery.json', 'itemMastery', 'WM').map(entry => withWeapons(entry, weapons[entry.name]));
  });
}

main();
