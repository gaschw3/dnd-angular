#!/usr/bin/env node
/**
 * Sorts a JSON array file (or a nested array property inside a JSON object) in place
 * without altering any entry's structure or key order.
 *
 * Usage:
 *   node scripts/sort-json.mjs <file> --by <field1,field2,...> [--key <arrayProp>] [--dry-run]
 *
 * Examples:
 *   node scripts/sort-json.mjs src/assets/data/2026/otherFeatures.json --by featureType,name
 *   node scripts/sort-json.mjs src/assets/data/2026/otherFeatures.json --by source,name
 *   node scripts/sort-json.mjs src/assets/data/2026/otherFeatures.json --by name
 *   node scripts/sort-json.mjs src/assets/data/2026/feats.json --by category,source,name
 *   node scripts/sort-json.mjs src/assets/data/2026/classes/fighter.json --key subclass --by edition:desc,name
 *   node scripts/sort-json.mjs src/assets/data/2024/spells.json --key spell --by level,name
 */

import fs from 'node:fs';
import path from 'node:path';

function printUsage() {
  console.log(`Usage:
  node scripts/sort-json.mjs <file> --by <field1[,field2,...]> [--key <arrayProp>] [--dry-run]

Options:
  --by <fields>     Comma-separated fields to sort by. Append :desc for descending.
                    Array fields (like featureType) automatically sort by their first element.
                    Supports dot paths (e.g. prerequisite.0.level.level).
  --key <prop>      If the JSON root is an object, sort the array at root[prop] (e.g. subclass, spell).
  --dry-run         Preview the first 25 sorted items without modifying the file.`);
}

function parseArgs(argv) {
  const opts = { file: '', by: [], key: '', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg === '--by' && argv[i + 1]) {
      opts.by = argv[++i]
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .map(spec => {
          const [field, dir] = spec.split(':');
          return { field: field.trim(), desc: (dir || '').toLowerCase() === 'desc' };
        });
    } else if (arg === '--key' && argv[i + 1]) {
      opts.key = argv[++i].trim();
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (!arg.startsWith('-') && !opts.file) {
      opts.file = arg;
    }
  }
  return opts;
}

function detectIndent(rawText) {
  const match = rawText.match(/\n([ \t]+)"/);
  return match ? match[1] : 2;
}

function getValue(obj, fieldPath) {
  let cur = obj;
  for (const seg of fieldPath.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[seg];
  }
  // Unwrap single/multi-element arrays (e.g. featureType: ["MV"]) to their first value
  if (Array.isArray(cur)) {
    return cur[0];
  }
  return cur;
}

function compareValues(a, b) {
  const aMissing = a === undefined || a === null || a === '';
  const bMissing = b === undefined || b === null || b === '';
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1; // push missing values to the end
  if (bMissing) return -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: 'base'
  });
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.file || opts.by.length === 0) {
    printUsage();
    process.exit(1);
  }

  const filePath = path.resolve(opts.file);
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }

  const rawText = fs.readFileSync(filePath, 'utf8');
  const indent = detectIndent(rawText);
  const data = JSON.parse(rawText);

  let targetArray;
  if (Array.isArray(data)) {
    targetArray = data;
  } else if (opts.key && Array.isArray(data?.[opts.key])) {
    targetArray = data[opts.key];
  } else {
    console.error(
      opts.key
        ? `Property "${opts.key}" is not an array in ${opts.file}`
        : `Root JSON value is not an array. Pass --key <prop> to sort a nested array (available: ${Object.keys(data || {}).filter(k => Array.isArray(data[k])).join(', ') || 'none'}).`
    );
    process.exit(1);
  }

  // Keep leading metadata objects (keys all starting with '_', like _pricing in items.json) pinned at the top
  const isHeaderEntry = item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const keys = Object.keys(item);
    return keys.length > 0 && keys.every(key => key.startsWith('_'));
  };
  let headerCount = 0;
  while (headerCount < targetArray.length && isHeaderEntry(targetArray[headerCount])) {
    headerCount++;
  }

  // JS Array.prototype.sort is stable, so ties preserve existing relative order
  const sortable = targetArray.slice(headerCount);
  sortable.sort((a, b) => {
    for (const { field, desc } of opts.by) {
      const cmp = compareValues(getValue(a, field), getValue(b, field));
      if (cmp !== 0) {
        return desc ? -cmp : cmp;
      }
    }
    return 0;
  });
  targetArray.splice(headerCount, sortable.length, ...sortable);

  const bySummary = opts.by.map(s => (s.desc ? `${s.field}:desc` : s.field)).join(', ');

  if (opts.dryRun) {
    console.log(`[dry-run] Would sort ${targetArray.length} items in ${opts.file}${opts.key ? `.${opts.key}` : ''} by (${bySummary}):`);
    for (const item of targetArray.slice(0, 25)) {
      const cols = opts.by.map(s => `${s.field}=${JSON.stringify(getValue(item, s.field))}`).join(' | ');
      const label = item?.name ? `${item.name} (${cols})` : cols;
      console.log(`  - ${label}`);
    }
    if (targetArray.length > 25) {
      console.log(`  ... and ${targetArray.length - 25} more`);
    }
    return;
  }

  const trailingNewline = rawText.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(filePath, JSON.stringify(data, null, indent) + trailingNewline, 'utf8');
  console.log(`Sorted ${targetArray.length} items in ${opts.file}${opts.key ? `.${opts.key}` : ''} by (${bySummary}).`);
}

main();
