/**
 * Shared 5etools normalization utilities for converting raw 5etools JSON files
 * into the cleaned format used by dnd-angular.
 */

import fs from 'node:fs';

// Map 5etools source codes to the app's display source names
export const SOURCE_MAP = {
  XPHB: "PHB'24",
  XDMG: "DMG'24",
  XMM: "MM'24"
};

// Sources to exclude during extraction (e.g. Plane Shift supplements)
export const EXCLUDED_SOURCES = new Set(['PSA', 'PSD', 'PSI', 'PSK', 'PSX', 'PSZ']);

// Known 2024-rules source codes (used when entries don't explicitly set edition: "one")
export const SOURCES_2024 = new Set([
  'XPHB',
  "PHB'24",
  'XDMG',
  "DMG'24",
  'XMM',
  "MM'24",
  'FRHoF',
  'FRAiF',
  'AU',
  'EFA',
  'RHW',
  'ABH',
  'PL',
  'LFL',
  'WoW'
]);

export const OPTIONAL_FEATURE_META = {
  FS: { code: 'FS', label: 'Fighting Styles', defaultSlug: 'archery' },
  MV: { code: 'MV', label: 'Maneuvers', defaultSlug: 'ambush' },
  AS: { code: 'AS', label: 'Arcane Shots', defaultSlug: 'banishing-shot' },
  RN: { code: 'RN', label: 'Runes', defaultSlug: 'cloud-rune' },
  EI: { code: 'EI', label: 'Eldritch Invocations', defaultSlug: 'agonizing-blast' },
  MM: { code: 'MM', label: 'Metamagic Options', defaultSlug: 'careful-spell' },
  AI: { code: 'AI', label: 'Artificer Infusions', defaultSlug: 'enhanced-defense' },
  EX: { code: 'EX', label: 'Tactical Exploits', defaultSlug: '' },
  SP: { code: 'SP', label: 'Scholarly Pursuits', defaultSlug: '' },
  PB: { code: 'PB', label: 'Pact Boons', defaultSlug: '' },
  ED: { code: 'ED', label: 'Elemental Disciplines', defaultSlug: '' },
  RP: { code: 'RP', label: 'Renown Perks', defaultSlug: '' },
  DM: { code: 'DM', label: 'Dragonmarks', defaultSlug: 'mark-of-detection' }
};

export const ABILITY_NAMES = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma'
};

// Tags whose 5etools pipe format is Name|Source|DisplayText
const STANDARD_SOURCED_TAGS = new Set([
  'item',
  'spell',
  'feat',
  'creature',
  'action',
  'condition',
  'skill',
  'status',
  'sense',
  'language',
  'disease',
  'itemMastery',
  'background',
  'race'
]);

export function normalizeSource(source) {
  if (!source) return source;
  return SOURCE_MAP[source] ?? source;
}

export function is2024Entry(entry) {
  if (!entry) return false;
  if (entry.edition === 'one') return true;
  if (entry.edition === 'classic') return false;
  return SOURCES_2024.has(entry.source);
}

export function slugify(name) {
  return String(name ?? '')
    .replace(/<[^>]*>/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function titleCase(str) {
  return String(str || '').replace(/\b([a-z])/g, m => m.toUpperCase());
}

export function normalizeFeatureTypeCode(rawCode) {
  if (!rawCode) return '';
  return String(rawCode).split(':')[0].trim().toUpperCase();
}

export function buildOtherFeatureLink(typeCode, firstSlug, label) {
  const meta = OPTIONAL_FEATURE_META[typeCode];
  const code = meta?.code || (typeCode && typeCode !== 'OTHER' ? typeCode : '');
  const slug = firstSlug || meta?.defaultSlug || '';
  const text = label || meta?.label || 'Options';
  const query = code ? `?type=${code}` : '';
  return `{@other-features ${slug}${query}|${text}}`;
}

/**
 * Rewrites 5etools inline {@tag ...} syntax to match LinkmakerPipe conventions.
 * Uses placeholders so nested tags resolve innermost-first while each tag converts once.
 */
export function convertInlineTags(text, ctx = {}) {
  if (typeof text !== 'string' || !text.includes('{@')) {
    return text;
  }

  const placeholders = [];
  const innermostRe = /\{@([\w-]+)(?:\s([^{}]+))?\}/g;
  let current = text;

  for (let pass = 0; pass < 6 && current.includes('{@'); pass++) {
    let matched = false;
    current = current.replace(innermostRe, (_fullMatch, tag, rawBody = '') => {
      matched = true;
      const converted = convertSingleTag(tag, rawBody.trim(), ctx);
      const token = `\u0000TAG_${placeholders.length}\u0000`;
      placeholders.push(converted);
      return token;
    });
    if (!matched) break;
  }

  const tokenRe = /\u0000TAG_(\d+)\u0000/g;
  for (let pass = 0; pass < 6 && current.includes('\u0000TAG_'); pass++) {
    current = current.replace(tokenRe, (_m, idx) => placeholders[Number(idx)] ?? '');
  }

  return current;
}

function convertSingleTag(tag, rawBody, ctx) {
  const parts = rawBody.split('|');

  switch (tag) {
    case 'variantrule': {
      const name = parts[0];
      const display = parts[2];
      return display ? `{@rule ${name}|${display}}` : `{@rule ${name}}`;
    }

    case 'filter': {
      const label = parts[0];
      const page = (parts[1] || '').toLowerCase();
      const rest = parts.slice(2).join('|');

      if (page === 'optionalfeatures') {
        const ftMatch = rest.match(/feature type=([^|]+)/i);
        const code = ftMatch ? normalizeFeatureTypeCode(ftMatch[1]) : 'OTHER';
        const firstSlug = ctx.firstOptionSlugByType?.[code] || OPTIONAL_FEATURE_META[code]?.defaultSlug || '';
        return buildOtherFeatureLink(code, firstSlug, label);
      }

      if (page === 'feats' && /category=FS\b/i.test(rest)) {
        const firstSlug = ctx.firstOptionSlugByType?.FS || OPTIONAL_FEATURE_META.FS.defaultSlug;
        return buildOtherFeatureLink('FS', firstSlug, label);
      }

      if (page === 'feats' && /category=EB\b/i.test(rest)) {
        return `{@epic-boon |${label}}`;
      }

      return label;
    }

    case '5etools': {
      const label = parts[0];
      const target = (parts[1] || '').toLowerCase();
      if (target.startsWith('feats')) return `{@feat |${label}}`;
      if (target.startsWith('spells')) return `{@spell |${label}}`;
      if (target.startsWith('items')) return `{@item |${label}}`;
      return label;
    }

    case 'itemProperty':
    case 'object':
    case 'hazard':
    case 'deck':
    case 'table':
    case 'vehupgrade':
    case 'vehicle':
    case 'trap': {
      return parts[2] || parts[0];
    }

    case 'quickref': {
      return parts[4] || parts[0];
    }

    // {@book shown text|source|chapter|heading}
    case 'book':
    case 'adventure': {
      return parts[0];
    }

    case 'card': {
      return parts[3] || parts[0];
    }

    case 'classFeature':
    case 'subclassFeature':
    case 'subclass':
    case 'deity':
    case 'link': {
      return parts[0];
    }

    case 'class': {
      const className = parts[0];
      const display = parts[2];
      return display ? `{@class ${className}|${display}}` : `{@class ${className}}`;
    }

    case 'optfeature': {
      const name = parts[0];
      const display = parts[2] || name;
      const slug = slugify(name);
      return `{@other-features ${slug}|${display}}`;
    }

    case 'feat': {
      const name = parts[0];
      const display = parts[2];
      if (/^Boon of /i.test(name)) {
        return display ? `{@epic-boon ${name}|${display}}` : `{@epic-boon ${name}}`;
      }
      return display ? `{@feat ${name}|${display}}` : `{@feat ${name}}`;
    }

    case 'dice': {
      const roll = parts[0];
      const display = parts[1];
      return display && display !== roll ? `{@dice ${roll}|${display}}` : `{@dice ${roll}}`;
    }

    case 'chance': {
      if (ctx.keepChance) {
        return `{@chance ${rawBody}}`;
      }
      // {@chance 50|50 percent} -> 50 percent or 50%
      return parts[1] || `${parts[0]}%`;
    }

    case 'note': {
      return `{@i ${rawBody}}`;
    }

    case 'bold': {
      return `{@b ${rawBody}}`;
    }

    case 'damage':
    case 'scaledamage':
    case 'scaledice':
    case 'dc':
    case 'hit':
    case 'i':
    case 'b':
    case 'tip':
      return rawBody ? `{@${tag} ${rawBody}}` : `{@${tag}}`;

    default: {
      if (STANDARD_SOURCED_TAGS.has(tag)) {
        const name = parts[0];
        const display = parts[2];
        return display ? `{@${tag} ${name}|${display}}` : `{@${tag} ${name}}`;
      }
      if (parts.length >= 3) {
        return `{@${tag} ${parts[0]}|${parts[2]}}`;
      }
      return rawBody ? `{@${tag} ${rawBody}}` : `{@${tag}}`;
    }
  }
}

export function stripTagsToPlainText(text, ctx = {}) {
  if (typeof text !== 'string') return String(text ?? '');
  const converted = convertInlineTags(text, ctx);
  return converted
    .replace(/<[^>]+>/g, '')
    .replace(/\{@[\w-]+\s+([^}]+)\}/g, (_m, body) => {
      const parts = body.split('|');
      return parts.length >= 2 ? parts[parts.length - 1] || parts[0] : parts[0];
    });
}

export function formatTableCell(cell, ctx = {}) {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return cell;
  if (typeof cell === 'string') return convertInlineTags(cell, ctx);
  if (typeof cell === 'object') {
    if (cell.type === 'dice' && Array.isArray(cell.toRoll)) {
      return cell.toRoll.map(d => `${d.number}d${d.faces}`).join(' + ');
    }
    if (cell.type === 'bonus') {
      return cell.value >= 0 ? `+${cell.value}` : String(cell.value);
    }
    if (cell.type === 'bonusSpeed') {
      return cell.value > 0 ? `+${cell.value} ft.` : '—';
    }
    if (cell.type === 'cell' && cell.exact !== undefined) {
      return String(cell.exact);
    }
    if (cell.type === 'cell' && cell.roll) {
      return cell.roll.exact !== undefined
        ? String(cell.roll.exact)
        : `${cell.roll.min}–${cell.roll.max}`;
    }
    if (cell.entry) return convertInlineTags(String(cell.entry), ctx);
  }
  return String(cell);
}

/**
 * Recursively transforms an array of 5etools entries into the clean format
 * supported by EntryRendererComponent.
 */
export function transformEntries(entries, ctx = {}) {
  if (!Array.isArray(entries)) return [];
  const result = [];

  for (const entry of entries) {
    if (typeof entry === 'string') {
      result.push(convertInlineTags(entry, ctx));
      continue;
    }
    if (!entry || typeof entry !== 'object') {
      continue;
    }

    switch (entry.type) {
      case 'entries':
      case 'section': {
        const cleanedChildren = transformEntries(entry.entries, ctx);
        if (!entry.name) {
          result.push(...cleanedChildren);
        } else {
          result.push({
            type: 'entries',
            name: convertInlineTags(entry.name, ctx),
            entries: cleanedChildren
          });
        }
        break;
      }

      case 'list': {
        result.push({
          type: 'list',
          ...(entry.style ? { style: entry.style } : {}),
          items: transformEntries(entry.items, ctx)
        });
        break;
      }

      case 'item': {
        const out = { type: 'item', name: convertInlineTags(entry.name || '', ctx) };
        if (entry.entry !== undefined) {
          out.entry = convertInlineTags(entry.entry, ctx);
        } else if (Array.isArray(entry.entries)) {
          out.entries = transformEntries(entry.entries, ctx);
        }
        result.push(out);
        break;
      }

      case 'table': {
        const colLabels = (entry.colLabels || []).map(lbl => convertInlineTags(String(lbl), ctx));
        const colStyles = Array.isArray(entry.colStyles)
          ? entry.colStyles
          : colLabels.map(() => '');
        const rows = (entry.rows || []).map(row =>
          Array.isArray(row) ? row.map(cell => formatTableCell(cell, ctx)) : row
        );
        result.push({
          type: 'table',
          ...(entry.caption ? { caption: convertInlineTags(entry.caption, ctx) } : {}),
          colLabels,
          colStyles,
          rows
        });
        break;
      }

      case 'inset':
      case 'insetReadaloud': {
        result.push({
          type: 'inset',
          ...(entry.name ? { name: convertInlineTags(entry.name, ctx) } : {}),
          entries: transformEntries(entry.entries, ctx)
        });
        break;
      }

      case 'quote': {
        const quoteEntries = transformEntries(entry.entries, ctx);
        if (entry.by) {
          quoteEntries.push(`— ${convertInlineTags(entry.by, ctx)}`);
        }
        result.push({
          type: 'inset',
          entries: quoteEntries
        });
        break;
      }

      case 'inline': {
        const text = (entry.entries || [])
          .map(part => {
            if (typeof part === 'string') return convertInlineTags(part, ctx);
            if (part && typeof part === 'object' && part.type === 'link') {
              return convertInlineTags(String(part.entry || ''), ctx);
            }
            return '';
          })
          .join('');
        if (text) {
          result.push(text);
        }
        break;
      }

      case 'link': {
        if (entry.entry) {
          result.push(convertInlineTags(String(entry.entry), ctx));
        }
        break;
      }

      case 'image': {
        // 5etools internal webp paths don't exist in this app
        break;
      }

      default: {
        if (Array.isArray(entry.entries)) {
          result.push(...transformEntries(entry.entries, ctx));
        } else {
          console.warn(`  [warn] Unhandled entry type "${entry.type}" in "${ctx.entryName || 'unknown'}"`);
          result.push(entry);
        }
        break;
      }
    }
  }

  return result;
}

/**
 * Selects the latest edition of entries from a 5etools array:
 * - Drops _copy entries and EXCLUDED_SOURCES (Plane Shift, etc.)
 * - Keeps all 2024-rules entries
 * - Keeps older entries only if not reprinted by an included 2024 entry (by reprintedAs or name)
 */
export function selectLatestEntries(rawEntries, { only2024 = false, extraSkipNames = new Set() } = {}) {
  const real = (rawEntries || []).filter(
    e => !e._copy && !EXCLUDED_SOURCES.has(e.source)
  );

  const entries2024 = real.filter(is2024Entry);
  if (only2024) {
    return entries2024;
  }

  const keys2024 = new Set(entries2024.map(e => `${e.name}|${e.source}`.toLowerCase()));
  const names2024 = new Set([
    ...entries2024.map(e => e.name.toLowerCase()),
    ...[...extraSkipNames].map(n => n.toLowerCase())
  ]);

  const classic = real.filter(e => !is2024Entry(e));
  const keptClassic = [];
  const seenClassicNames = new Set();

  for (const entry of classic) {
    const nameLower = entry.name.toLowerCase();
    if (names2024.has(nameLower) || seenClassicNames.has(nameLower)) {
      continue;
    }

    let superseded = false;
    if (Array.isArray(entry.reprintedAs)) {
      for (const rep of entry.reprintedAs) {
        const uid = (typeof rep === 'string' ? rep : rep?.uid || '').toLowerCase();
        const repName = uid.split('|')[0];
        if (keys2024.has(uid) || names2024.has(repName)) {
          superseded = true;
          break;
        }
      }
    }
    if (superseded) {
      continue;
    }

    seenClassicNames.add(nameLower);
    keptClassic.push(entry);
  }

  // Deduplicate 2024 entries by name (preferring XPHB/PHB'24 if duplicates ever appear)
  const deduped2024 = [];
  const seen2024 = new Map();
  for (const entry of entries2024) {
    const key = entry.name.toLowerCase();
    if (!seen2024.has(key)) {
      seen2024.set(key, deduped2024.length);
      deduped2024.push(entry);
    } else if (entry.source === 'XPHB') {
      deduped2024[seen2024.get(key)] = entry;
    }
  }

  return [...deduped2024, ...keptClassic];
}

// Some output files are curated by hand after the first conversion (entries pruned, homebrew added,
// text edited), so regenerating them would silently discard that work. Returns true when the caller
// should skip writing; pass --force to regenerate from raw input anyway.
export function isCuratedOutput(outPath) {
  if (!fs.existsSync(outPath) || process.argv.includes('--force')) {
    return false;
  }
  console.log(`Skipping ${outPath}: it is curated by hand. Pass --force to regenerate it from raw input.`);
  return true;
}
