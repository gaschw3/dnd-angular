#!/usr/bin/env node
/**
 * Converts raw 5etools bestiary files into one file per book, the way the classes are split:
 *   - src/assets/data/2026/bestiary/index.json       (the books, in the order they win a shared name)
 *   - src/assets/data/2026/bestiary/<book>.json      (stat blocks)
 *   - src/assets/data/2026/bestiary/lore/<book>.json (descriptions by monster id, loaded when a card's Lore tab opens)
 *
 * Raw input (data/raw-input/bestiary):
 *   <book>.json    the books in BOOKS below
 *   bases/         2014 books and racial templates that some monsters are written as edits of; never output themselves
 *   fluff/         descriptions, per book; pictures are dropped
 *
 * Usage:
 *   node scripts/convert-bestiary.mjs
 *   node scripts/convert-bestiary.mjs --in <dir> --out <dir>
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ABILITY_NAMES, convertInlineTags, normalizeSource, slugify, stripTagsToPlainText, transformEntries } from './lib/5etools-utils.mjs';
import { abilityModifier, entryKey, mapStrings, proficiencyBonus, resolveCopy } from './lib/5etools-copy.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// earlier books win a name that two of them share; `only` takes just the player companions with no 2024 version
const BOOKS = [
  { file: 'xmm.json', name: 'Monster Manual (2024)' },
  { file: 'xphb.json', name: "Player's Handbook (2024)" },
  { file: 'xdmg.json', name: "Dungeon Master's Guide (2024)" },
  { file: 'fraif.json', name: 'Forgotten Realms: Adventures in Faerûn' },
  { file: 'efa.json', name: 'Eberron: Forge of the Artificer' },
  { file: 'rhw.json', name: 'Ravenloft: The Horrors Within' },
  { file: 'au.json', name: 'Arcana Unleashed' },
  { file: 'wow.json', name: 'World of Warcraft' },
  { file: 'mpmm.json', name: 'Mordenkainen Presents: Monsters of the Multiverse' },
  { file: 'bam.json', name: "Boo's Astral Menagerie" },
  { file: 'mot.json', name: 'Mythic Odysseys of Theros' },
  { file: 'ggr.json', name: "Guildmasters' Guide to Ravnica" },
  { file: 'idrotf.json', name: 'Icewind Dale: Rime of the Frostmaiden' },
  { file: 'ftd.json', name: "Fizban's Treasury of Dragons", only: ['Drake Companion'] },
  { file: 'tce.json', name: "Tasha's Cauldron of Everything", only: ['Dancing Item', 'Mighty Servant of Leuk-o', 'Shadow Spirit', 'Wildfire Spirit'] },
  { file: 'xge.json', name: "Xanathar's Guide to Everything", only: ['Tiny Servant'] }
];

// things the app lists under another name, by tag; the text keeps the book's wording
const APP_NAMES = {
  item: {
    crystal: 'Arcane Focus, Crystal',
    orb: 'Arcane Focus, Orb',
    rod: 'Arcane Focus, Rod',
    wand: 'Arcane Focus, Wand',
    'acid (vial)': 'Acid',
    "alchemist's fire (flask)": "Alchemist's Fire",
    'holy water (flask)': 'Holy Water',
    'silvered longsword': 'Longsword',
    '+1 longsword': 'Longsword',
    'potion of cold resistance': 'Potion of (Elemental) Resistance'
  },
  action: { 'cast a spell': 'Magic', 'use an object': 'Utilize' }
};

// things the app has no page for, left as plain text
const NO_PAGE = {
  item: new Set([
    'defender', 'energy cell', 'frostmourne', 'helm of domination', 'laser pistol', 'professor orb', 'professor skant',
    'shalamayne', 'sulfuras, hand of ragnaros', 'talarith', 'the codicil of white'
  ]),
  spell: new Set(['blade of disaster', 'create magen']),
  variantrule: new Set(['damage', 'grappling', 'object', 'player characters as lycanthropes', 'possession'])
};

// typed up by hand, so it's listed but never written
const HOMEBREW = { name: 'Homebrew', source: 'BREW', file: 'brew.json' };

const ABILITIES = Object.keys(ABILITY_NAMES);
const SPELL_LEVELS = ['Cantrips (at will)', '1st level', '2nd level', '3rd level', '4th level', '5th level', '6th level', '7th level', '8th level', '9th level'];

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const isEmpty = value => value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
const withoutEmpty = object => Object.fromEntries(Object.entries(object).filter(([, value]) => !isEmpty(value)));

function parseArgs(argv) {
  const opts = {
    in: path.join(ROOT_DIR, 'data', 'raw-input', 'bestiary'),
    out: path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'bestiary')
  };
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--in' || argv[i] === '--out') && argv[i + 1]) {
      opts[argv[i].slice(2)] = path.resolve(argv[++i]);
    }
  }
  return opts;
}

// ---------- text ----------

const labelOf = body => {
  const parts = body.trim().split('|');
  return parts[2] || parts[0];
};

// stat block tags the app has no formatting for, and ones that would link to pages it doesn't have
function simplifyTags(text) {
  return text
    .replace(/{@hom}/g, '{@i Hit or Miss:} ')
    .replace(/{@actSaveSuccessOrFail}/g, '{@i Failure or Success:}')
    .replace(/{@actSaveFail 1}/g, '{@i First Failure:}')
    .replace(/{@actSaveFail 2}/g, '{@i Second Failure:}')
    .replace(/{@actSaveFailBy (\d+)}/g, '{@i Failure by $1 or More:}')
    .replace(/{@actResponse d}/g, '{@actResponse}')
    .replace(/{@actSave (\w{3})}/g, (_tag, ability) => `{@actSave ${ABILITY_NAMES[ability]}}`)
    .replace(/{@hitYourSpellAttack( [^}]*)?}/g, (_tag, label) => label?.trim() || 'your spell attack modifier')
    .replace(/{@dcYourSpellSave( [^}]*)?}/g, (_tag, label) => label?.trim() || 'your spell save DC')
    .replace(/{@recharge 6}/g, '{@recharge}')
    .replace(/{@spell feeblemind(\|[^}]*)?}/gi, '{@spell Befuddlement}') // its 2024 name
    .replace(/{@(item|action) ([^}|]+)([^}]*)}/g, (tag, kind, name, rest) => {
      const appName = APP_NAMES[kind][name.toLowerCase()];
      return appName ? `{@${kind} ${appName}||${labelOf(name + rest)}}` : tag;
    })
    .replace(/{@(item|spell|variantrule) ([^}|]+)([^}]*)}/g, (tag, kind, name, rest) =>
      NO_PAGE[kind].has(name.toLowerCase()) ? labelOf(name + rest) : tag
    )
    .replace(/{@(?:reward|cult|race|deity|language|creatureFluff) ([^}]+)}/g, (_tag, body) => labelOf(body));
}

// block types the entry renderer doesn't draw, as the nearest one it does
function simplifyBlock(block) {
  if (Array.isArray(block)) {
    return block.map(simplifyBlock);
  }
  if (!block || typeof block !== 'object') {
    return block;
  }
  const out = Object.fromEntries(Object.entries(block).map(([key, value]) => [key, simplifyBlock(value)]));
  if (out.type === 'itemSub') {
    out.type = 'item';
  } else if (out.type?.startsWith('variant')) {
    out.type = 'inset';
  } else if (out.type === 'quote' && out.from) {
    out.by = [out.by, `{@i ${out.from}}`].filter(Boolean).join(', ');
  } else if (out.type?.startsWith('inset') && !out.name && out.entries?.length === 1 && out.entries[0].type === 'quote') {
    return out.entries[0]; // a quote becomes a box of its own
  }
  return out;
}

// turns raw entries into app entries, following `renames` for links to monsters that have a new name
function createTextTools(ids, renames, unknownCreatures) {
  const linkCreature = (tag, body, owner) => {
    const [name, , display] = body.split('|');
    if (ids.has(slugify(name))) {
      return tag;
    }
    const renamed = renames.get(name.toLowerCase());
    if (!renamed || !ids.has(slugify(renamed))) {
      unknownCreatures.add(`${name} (in ${owner})`);
      return display || name;
    }
    return `{@creature ${renamed}||${display || name}}`;
  };
  const prepare = (value, owner) =>
    simplifyTags(value).replace(/{@creature ([^}]+)}/g, (tag, body) => linkCreature(tag, body, owner));
  const text = (value, owner) => convertInlineTags(prepare(value, owner), { keepChance: true });
  return {
    text,
    plain: (value, owner) => stripTagsToPlainText(text(value, owner)),
    entries: (raw, owner) => {
      const prepared = mapStrings(simplifyBlock(raw ?? []), value => prepare(value, owner));
      return transformEntries(prepared, { entryName: owner, keepChance: true });
    }
  };
}

// ---------- stat blocks ----------

function convertMonster(raw, tools, hasLore) {
  const { name } = raw;
  const text = value => tools.text(value, name);
  const plain = value => tools.plain(value, name);
  const block = entry => ({ name: text(entry.name), entries: tools.entries(entry.entries, name) });
  const blocks = list => (list ?? []).map(block);
  const casting = splitSpellcasting(raw.spellcasting ?? [], text, block);
  const abilities = ABILITIES.map(ability => raw[ability]);
  const hasScores = abilities.every(score => typeof score === 'number');

  return withoutEmpty({
    name,
    source: normalizeSource(raw.source),
    page: raw.page,
    cr: raw.cr?.cr ?? raw.cr ?? 'N/A',
    crNote: formatCrNote(raw.cr),
    xpLair: raw.cr?.xpLair,
    size: raw.size,
    type: convertType(raw.type),
    alignment: raw.alignment,
    // what a form that keeps some of your own statistics says in their place
    notes: [
      raw.typeNote && plain(raw.typeNote).replace(/^\(|\)$/g, ''),
      ...new Set(hasScores ? [] : abilities.map(score => score.special)),
      raw.skill?.special && plain(raw.skill.special)
    ].filter(Boolean),
    ac: mapStrings(raw.ac, text),
    hp: raw.hp.isTemporary ? { special: `${raw.hp.special} (Temporary Hit Points)` } : raw.hp,
    speed: convertSpeed(raw.speed),
    initiative: raw.initiative === undefined || !hasScores ? undefined : initiativeBonus(raw),
    ...(hasScores ? Object.fromEntries(ABILITIES.map((ability, i) => [ability, abilities[i]])) : {}),
    save: raw.save,
    skill: convertSkills(raw.skill),
    vulnerable: mapStrings(raw.vulnerable, text),
    resist: mapStrings(raw.resist, text),
    immune: mapStrings(raw.immune, text),
    conditionImmune: mapStrings(raw.conditionImmune, text),
    gear: (raw.gear ?? []).map(item => text(formatGear(item))),
    senses: raw.senses?.map(plain),
    passive: raw.passive,
    languages: raw.languages?.map(text),
    trait: [...blocks(raw.trait), ...casting.trait],
    spellcasting: casting.sections,
    action: [...blocks(raw.action), ...casting.action],
    bonus: [...blocks(raw.bonus), ...casting.bonus],
    reaction: [...blocks(raw.reaction), ...casting.reaction],
    legendaryHeader: raw.legendaryHeader?.map(text),
    legendaryUses: raw.legendary ? formatLegendaryUses(raw) : undefined,
    legendary: [...blocks(raw.legendary), ...casting.legendary],
    mythicHeader: raw.mythicHeader?.map(text),
    mythic: blocks(raw.mythic),
    variant: tools.entries(raw.variant, name),
    hasToken: raw.hasToken,
    hasLore: hasLore || undefined
  });
}

function formatCrNote(cr) {
  return cr?.lair ? `${cr.lair} in lair` : cr?.coven ? `${cr.coven} in coven` : undefined;
}

function formatLegendaryUses(raw) {
  const uses = raw.legendaryActions ?? 3;
  return raw.legendaryActionsLair ? `${uses}, or ${raw.legendaryActionsLair} in lair` : String(uses);
}

function convertType(type) {
  if (typeof type === 'string') {
    return type;
  }
  if (type.typeHidden) {
    return undefined;
  }
  const tags = type.tags?.map(tag => (typeof tag === 'string' ? tag : tag.tag));
  return tags || type.swarmSize || typeof type.type === 'object' ? { ...type, ...(tags ? { tags } : {}) } : type.type;
}

function convertSpeed(raw) {
  const { canHover: _canHover, alternate, choose, ...speed } = raw; // hovering is spelled out in the fly speed
  for (const [kind, options] of Object.entries(alternate ?? {})) {
    const others = options.map(option => `${option.number} ft. ${option.condition.replace(/^\(|\)$/g, '')}`);
    speed[kind] = { number: speed[kind].number ?? speed[kind], condition: `(${others.join(', ')})` };
  }
  if (choose) {
    speed[choose.from.join(' or ')] = { number: choose.amount, condition: choose.note };
  }
  return speed;
}

function convertSkills(raw) {
  if (!raw) {
    return undefined;
  }
  const { other, special: _special, ...skills } = raw;
  for (const { oneOf } of other ?? []) {
    const options = Object.entries(oneOf);
    const [last, bonus] = options.pop();
    skills[`plus one of ${[...options.map(([skill, value]) => `${skill} ${value}`), last].join(', ')}`] = bonus;
  }
  return Object.keys(skills).length ? skills : undefined;
}

function initiativeBonus(raw) {
  if (typeof raw.initiative === 'number') {
    return raw.initiative;
  }
  const times = raw.initiative.proficiency;
  return times ? abilityModifier(raw.dex) + times * proficiencyBonus(raw.cr) : undefined;
}

// "dagger|xphb", or { item, quantity, displayName }
function formatGear(gear) {
  const { item, quantity, displayName } = typeof gear === 'string' ? { item: gear } : gear;
  const [name] = item.split('|');
  return `{@item ${name}${displayName ? `||${displayName}` : ''}}${quantity ? ` (${quantity})` : ''}`;
}

// Spell lists keep a section of their own. An ability that only names its spells in its text
// (Charm, Counterspell...) is an ordinary action, reaction and so on.
function splitSpellcasting(raw, text, block) {
  const out = { sections: [], trait: [], action: [], bonus: [], reaction: [], legendary: [] };
  for (const casting of raw) {
    const rows = spellRows(casting).map(row => ({ label: row.label, spells: row.spells.map(text) }));
    if (!rows.length) {
      out[casting.displayAs ?? 'trait'].push(block({ name: casting.name, entries: casting.headerEntries }));
      continue;
    }
    out.sections.push(withoutEmpty({
      name: text(casting.name),
      headerEntries: casting.headerEntries.map(text),
      rows,
      footerEntries: casting.footerEntries?.map(text)
    }));
  }
  return out;
}

function spellRows(casting) {
  const hidden = new Set(casting.hidden);
  const rows = [];
  const add = (label, spells) => {
    const listed = (spells ?? []).filter(spell => !spell.hidden).map(spell => spell.entry ?? spell);
    if (listed.length) {
      rows.push({ label, spells: listed });
    }
  };
  // keyed by number of uses: "2" shared between the spells, "2e" for each of them
  const addUses = (kind, label) => {
    for (const key of Object.keys(casting[kind] ?? {}).sort((a, b) => parseInt(b, 10) - parseInt(a, 10))) {
      add(`${label(parseInt(key, 10))}${key.endsWith('e') ? ' each' : ''}`, casting[kind][key]);
    }
  };

  for (const [level, group] of Object.entries(casting.spells ?? {})) {
    add(`${SPELL_LEVELS[level]}${group.slots ? ` (${group.slots} slot${group.slots > 1 ? 's' : ''})` : ''}`, group.spells);
  }
  if (!hidden.has('will')) {
    add('At will', casting.will);
  }
  if (!hidden.has('daily')) {
    addUses('daily', uses => `${uses}/day`);
  }
  addUses('charges', uses => `${uses} charge${uses > 1 ? 's' : ''}`);

  const known = ['spells', 'will', 'daily', 'charges'];
  const missed = ['recharge', 'rest', 'restLong', 'weekly', 'legendary'].filter(kind => casting[kind] && !hidden.has(kind));
  if (missed.length) {
    console.warn(`  [warn] "${casting.name}" has spell lists this script only knows as ${known.join(', ')}: ${missed.join(', ')}`);
  }
  return rows;
}

// ---------- lore ----------

function convertLore(raw, monster, tools) {
  // the first heading is usually the monster's own name, which is already on the card
  const sections = (raw?.entries ?? []).flatMap(entry =>
    entry.type === 'section' && (!entry.name || entry.name === monster.name) ? entry.entries : [entry]
  );
  return tools.entries(sections, monster.name);
}

// ---------- main ----------

function loadBooks(dir) {
  const books = BOOKS.map(book => ({ ...book, monsters: readJson(path.join(dir, book.file)).monster }));
  const bases = ['mm.json', 'toa.json'].flatMap(file => readJson(path.join(dir, 'bases', file)).monster);
  const byKey = new Map([...books.flatMap(book => book.monsters), ...bases].map(monster => [entryKey(monster), monster]));
  const templates = new Map(readJson(path.join(dir, 'bases', 'template.json')).monsterTemplate.map(item => [entryKey(item), item]));

  const taken = new Set();
  for (const book of books) {
    const missing = (book.only ?? []).filter(name => !book.monsters.some(monster => monster.name === name));
    if (missing.length) {
      throw new Error(`${book.file} has no ${missing.join(', ')}`);
    }
    book.monsters = book.monsters.filter(monster => {
      const id = slugify(monster.name);
      if ((book.only && !book.only.includes(monster.name)) || taken.has(id)) {
        if (!book.only) {
          console.log(`  left out ${monster.name} (${monster.source}): an earlier book has it`);
        }
        return false;
      }
      taken.add(id);
      return true;
    }).map(monster => fillIn(resolveCopy(monster, byKey, templates)));
  }
  return { books, bases, ids: taken };
}

// "<$title_short_name$> has advantage..." in text that came from a template
function fillIn(monster) {
  return mapStrings(monster, value => value.replaceAll('<$title_short_name$>', `The ${monster.name.toLowerCase()}`));
}

function loadLore(dir) {
  const files = fs.readdirSync(path.join(dir, 'fluff')).map(file => readJson(path.join(dir, 'fluff', file)).monsterFluff);
  const byKey = new Map(files.flat().map(entry => [entryKey(entry), entry]));
  return monster => {
    const entry = byKey.get(entryKey(monster));
    return entry && resolveCopy(entry, byKey);
  };
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { books, bases, ids } = loadBooks(opts.in);
  const loreOf = loadLore(opts.in);

  // the 2014 books say what each of their monsters is called now
  const renames = new Map([
    ['necromancer', 'Necromancer Wizard'], // from Volo's Guide, which isn't one of the inputs
    ...bases.filter(monster => monster.reprintedAs).map(monster => {
      const [target] = monster.reprintedAs;
      return [monster.name.toLowerCase(), (target.uid ?? target).split('|')[0]];
    })
  ]);
  const unknownCreatures = new Set();
  const tools = createTextTools(ids, renames, unknownCreatures);

  const index = [];
  for (const { file, name, monsters } of books) {
    const lore = {};
    const converted = monsters.map(raw => {
      const entries = convertLore(loreOf(raw), raw, tools);
      if (entries.length) {
        lore[slugify(raw.name)] = entries;
      }
      return convertMonster(raw, tools, entries.length > 0);
    });
    converted.sort((a, b) => a.name.localeCompare(b.name));
    writeJson(path.join(opts.out, file), converted);
    if (Object.keys(lore).length) {
      writeJson(path.join(opts.out, 'lore', file), lore);
    }
    index.push({ name, source: converted[0].source, file });
    console.log(`Converted ${file}: ${converted.length} monsters, ${Object.keys(lore).length} with lore`);
  }
  index.push(HOMEBREW);
  writeJson(path.join(opts.out, 'index.json'), index);

  console.log(`${ids.size} monsters in ${index.length} files -> ${path.relative(ROOT_DIR, opts.out)}`);
  if (unknownCreatures.size) {
    console.log(`Left as plain text, since none of these books has the monster:\n  ${[...unknownCreatures].sort().join('\n  ')}`);
  }
}

main();
