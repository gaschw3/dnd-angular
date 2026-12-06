#!/usr/bin/env node
/**
 * Converts raw 5etools feats.json into:
 *   - src/assets/data/2026/feats.json       (Origin, General, and non-reprinted legacy feats)
 *   - src/assets/data/2026/epic-boons.json  (Epic Boon feats: category === "EB")
 *
 * Excluded here:
 *   - Dark Gifts (category "DG"): excluded completely
 *   - Fighting Style feats (category "FS", "FS:P", "FS:R"): routed to otherFeatures.json ("FS")
 *   - Dragonmark feats (category "D" and EFA Greater/Potent Dragonmarks): routed to otherFeatures.json ("DM")
 *
 * Usage:
 *   node scripts/convert-feats.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  is2024Entry,
  normalizeSource,
  selectLatestEntries,
  transformEntries
} from './lib/5etools-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_PATH = path.join(ROOT_DIR, 'scripts', 'raw-input', 'feats.json');
const DEFAULT_FEATS_OUT = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'feats.json');
const DEFAULT_BOONS_OUT = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'epic-boons.json');

function normalizeAbility(rawAbility) {
  if (!Array.isArray(rawAbility) || rawAbility.length === 0) return undefined;
  return rawAbility.map(ab => {
    if (ab?.choose) {
      return {
        ...ab,
        choose: {
          ...ab.choose,
          // Feat model expects choose.amount to always be defined (defaults to 1 in 5etools)
          amount: ab.choose.amount ?? 1
        }
      };
    }
    return ab;
  });
}

function normalizePrerequisite(rawPrereq) {
  if (!Array.isArray(rawPrereq) || rawPrereq.length === 0) return undefined;
  return rawPrereq.map(p => {
    const out = {};
    if (p.level !== undefined) out.level = p.level;
    if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) {
      out.spellcasting = true;
    }
    if (Array.isArray(p.race)) {
      out.race = p.race.map(r => ({
        name: r.subrace ? `${r.name} (${r.subrace})` : r.name
      }));
    }
    if (Array.isArray(p.class)) {
      out.class = p.class;
    }
    if (Array.isArray(p.ability)) {
      out.ability = p.ability;
    }
    if (Array.isArray(p.feat)) {
      // Strip "|source" suffix so Feat model's `{@feat ...}` renders cleanly
      out.feat = p.feat.map(f => String(f).split('|')[0].trim());
    }
    if (Array.isArray(p.feature)) {
      out.feature = p.feature;
    }
    if (Array.isArray(p.campaign)) {
      out.campaign = p.campaign;
    }
    if (Array.isArray(p.proficiency)) {
      const profTexts = p.proficiency.flatMap(obj =>
        Object.entries(obj).map(([k, v]) => (typeof v === 'string' ? `${v} ${k}` : k))
      );
      if (profTexts.length > 0) {
        out.feature = [...(out.feature || []), ...profTexts.map(t => `${t} proficiency`)];
      }
    }
    if (p.other && !out.feature) {
      out.feature = [p.other];
    }
    return out;
  }).filter(p => Object.keys(p).length > 0);
}

function convertFeat(rawFeat) {
  const ability = normalizeAbility(rawFeat.ability);
  const prerequisite = normalizePrerequisite(rawFeat.prerequisite);
  const category = rawFeat.category || 'G';

  return {
    name: rawFeat.name,
    source: normalizeSource(rawFeat.source),
    ...(rawFeat.page !== undefined ? { page: rawFeat.page } : {}),
    category,
    edition: is2024Entry(rawFeat) ? '2024' : '2014',
    ...(prerequisite?.length ? { prerequisite } : {}),
    ...(ability ? { ability } : {}),
    entries: transformEntries(rawFeat.entries, { entryName: rawFeat.name })
  };
}

export function isDragonmarkFeat(feat) {
  if (!feat) return false;
  if (feat.category === 'D') return true;
  if (feat.source === 'EFA' && /^(Greater (Aberrant )?Mark|Potent Dragonmark)/i.test(feat.name || '')) {
    return true;
  }
  return false;
}

function main() {
  const raw = JSON.parse(fs.readFileSync(DEFAULT_IN_PATH, 'utf8'));
  const allRaw = raw.feat || [];

  // Run latest-edition selection first so reprinted 2014 feats (e.g. ERLW Aberrant Dragonmark)
  // are properly superseded by their 2024 versions before category filtering.
  const selected = selectLatestEntries(allRaw).filter(f => {
    const cat = String(f.category || '');
    if (cat.startsWith('FS')) return false; // routed to otherFeatures.json ("FS")
    if (cat === 'DG') return false;         // Dark Gifts excluded completely
    if (isDragonmarkFeat(f)) return false;  // routed to otherFeatures.json ("DM")
    return true;
  });

  const epicBoons = [];
  const regularFeats = [];

  for (const feat of selected) {
    const converted = convertFeat(feat);
    if (converted.category === 'EB') {
      epicBoons.push(converted);
    } else {
      regularFeats.push(converted);
    }
  }

  regularFeats.sort((a, b) => a.name.localeCompare(b.name));
  epicBoons.sort((a, b) => a.name.localeCompare(b.name));

  fs.mkdirSync(path.dirname(DEFAULT_FEATS_OUT), { recursive: true });
  fs.writeFileSync(DEFAULT_FEATS_OUT, JSON.stringify(regularFeats, null, 2) + '\n', 'utf8');
  fs.writeFileSync(DEFAULT_BOONS_OUT, JSON.stringify(epicBoons, null, 2) + '\n', 'utf8');

  const catCounts = regularFeats.reduce((acc, f) => {
    acc[f.category] = (acc[f.category] || 0) + 1;
    return acc;
  }, {});

  console.log(
    `Converted feats -> ${path.relative(ROOT_DIR, DEFAULT_FEATS_OUT)}: ${regularFeats.length} (${JSON.stringify(catCounts)})`
  );
  console.log(
    `Converted epic boons -> ${path.relative(ROOT_DIR, DEFAULT_BOONS_OUT)}: ${epicBoons.length}`
  );
}

main();
