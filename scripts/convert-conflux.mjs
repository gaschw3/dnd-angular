#!/usr/bin/env node
/**
 * Pulls the traits, actions, bonus actions, reactions and legendary actions out of Conflux Creatures for the Monster Creator's picker:
 *   foundry-homebrew/Conflux_Creatures_1_34.json -> src/local-data/conflux.json (git-ignored)
 *
 * It's a Patreon creator's work, so src/local-data is only served by npm start and never goes into a build or deploy.
 * npm start runs this when the output is missing or out of date.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertInlineTags, transformEntries } from './lib/5etools-utils.mjs';
import { mapStrings } from './lib/5etools-copy.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIR = path.join(ROOT_DIR, 'foundry-homebrew');
const OUTPUT = path.join(ROOT_DIR, 'src', 'local-data', 'conflux.json');

const KINDS = ['trait', 'action', 'bonus', 'reaction', 'legendary'];
const DAMAGE_TYPES = 'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
const DICE_DAMAGE_RE = new RegExp(`{@dice ([^}]+}\\)?) (?=(?:${DAMAGE_TYPES})\\b)`, 'gi');
const DAMAGE_WORD_RE = new RegExp(`\\b(${DAMAGE_TYPES}) damage`, 'g');
const CONDITIONS = new Set(
  JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'conditions.json'), 'utf8')).map(({ name }) => name.toLowerCase())
);
const ATTACK_CODES = { mw: 'm', ms: 'm', rw: 'r', rs: 'r' };

const labelOf = body => body.split('|')[2] || body.split('|')[1] || body.split('|')[0];
const capitalize = word => word.charAt(0).toUpperCase() + word.slice(1);

// "{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}9 (...) slashing damage" in the 2024 wording
function modernize(text) {
  return text
    .replace(/{@atk ([\w,]+)}/g, (_tag, codes) => `{@atkr ${[...new Set(codes.split(',').map(code => ATTACK_CODES[code] ?? code))].join(',')}}`)
    .replace(/{@hit \+?(-?\d+)}\s+to hit[,.]/g, '{@hit $1},')
    .replace(/((?:reach|range) [^.{]*?ft\.)(?:,?\s+one (?:target|creature)\.?)?(\s*{@h})/g, '$1$2')
    .replace(DICE_DAMAGE_RE, '{@damage $1 ')
    .replace(DAMAGE_WORD_RE, (_match, type) => `${capitalize(type)} damage`)
    .replace(/{@(condition|status) ([a-z])/g, (_tag, kind, letter) => `{@${kind} ${letter.toUpperCase()}`)
    // the book's own creatures, conditions and diseases have no page here
    .replace(/{@(?:creature|disease) ([^}]+)}/g, (_tag, body) => labelOf(body))
    .replace(/{@(?:condition|status) ([^}]+)}/g, (tag, body) => (CONDITIONS.has(body.split('|')[0].toLowerCase()) ? tag : labelOf(body)));
}

// a plain type, or { type: { choose } } as the bestiary has it
function baseType(type) {
  const base = type?.type ?? type;
  return base && typeof base === 'object' ? { type: base } : base;
}

function findConfluxInput() {
  if (!fs.existsSync(SOURCE_DIR)) {
    return undefined;
  }
  const files = fs
    .readdirSync(SOURCE_DIR)
    .filter(name => /^Conflux_Creatures.*\.json$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return files.length ? path.join(SOURCE_DIR, files[files.length - 1]) : undefined;
}

function convertMonster(raw) {
  const text = value => modernize(convertInlineTags(value, { keepChance: true }));
  const out = { name: raw.name, source: 'ConfC', cr: raw.cr?.cr ?? raw.cr, type: baseType(raw.type) };
  for (const kind of KINDS) {
    const abilities = (raw[kind] ?? [])
      .filter(ability => ability.name && ability.entries?.length)
      .map(ability => ({
        name: text(ability.name),
        entries: mapStrings(transformEntries(ability.entries, { entryName: raw.name, keepChance: true }), modernize)
      }));
    if (abilities.length) {
      out[kind] = abilities;
    }
  }
  return out;
}

export function convertConflux({ onlyIfStale = false } = {}) {
  const modified = file => (file ? fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0 : 0);
  // keep the dev asset folder present even without the private source file, so ng serve never fails
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const input = findConfluxInput();
  if (!modified(input)) {
    console.warn(`No Conflux_Creatures*.json in ${path.relative(ROOT_DIR, SOURCE_DIR)}, so the Monster Creator won't list Conflux abilities`);
    return;
  }
  if (onlyIfStale && modified(OUTPUT) > Math.max(modified(input), modified(fileURLToPath(import.meta.url)))) {
    return;
  }
  const { monster } = JSON.parse(fs.readFileSync(input, 'utf8'));
  fs.writeFileSync(OUTPUT, JSON.stringify(monster.map(convertMonster)), 'utf8');
  console.log(`Converted ${monster.length} Conflux monsters -> ${path.relative(ROOT_DIR, OUTPUT)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  convertConflux();
}
