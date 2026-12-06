#!/usr/bin/env node
/**
 * Converts raw 5etools-format class JSON files into the cleaned per-class format
 * expected by the dnd-angular app (matching src/assets/data/2024/classes.json).
 *
 * Defaults:
 *   Input dir:   scripts/raw-input/classes
 *   Output dir:  src/assets/data/2026/classes
 *   Legacy data: src/assets/data/2024/classes.json (used to carry over fluff & custom subclass tables)
 *
 * Usage:
 *   node scripts/convert-classes.mjs
 *   node scripts/convert-classes.mjs fighter.json
 *   node scripts/convert-classes.mjs --in scripts/raw-input/classes --out src/assets/data/2026/classes
 *   node scripts/convert-classes.mjs --no-merge
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_IN_DIR = path.join(ROOT_DIR, 'scripts', 'raw-input', 'classes');
const DEFAULT_OUT_DIR = path.join(ROOT_DIR, 'src', 'assets', 'data', '2026', 'classes');
const DEFAULT_LEGACY_PATH = path.join(ROOT_DIR, 'src', 'assets', 'data', '2024', 'classes.json');

// Map 5etools source codes to the app's display source names
const SOURCE_MAP = {
  XPHB: "PHB'24",
  XDMG: "DMG'24",
  XMM: "MM'24"
};

// Sources to exclude during extraction (e.g. Plane Shift supplements)
const EXCLUDED_SOURCES = new Set(['PSA', 'PSD', 'PSI', 'PSK', 'PSX', 'PSZ']);

// Map 5etools optional-feature type prefixes to the app's /other-features?type=:type codes & labels
const OPTIONAL_FEATURE_META = {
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
  OR: { code: 'OR', label: 'Onomancy Resonants', defaultSlug: '' }
};

const ABILITY_NAMES = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma'
};

// Tags whose 5etools pipe format is Name|Source|DisplayText (converted to Name or Name|DisplayText)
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
  'race',
  'table'
]);

function normalizeSource(source) {
  if (!source) return source;
  return SOURCE_MAP[source] ?? source;
}

function slugify(name) {
  return String(name ?? '')
    .replace(/<[^>]*>/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeFeatureTypeCode(rawCode) {
  if (!rawCode) return '';
  // 5etools uses subtypes like "FS:F", "MV:B", "FS:P", etc. -> strip after ":"
  return String(rawCode).split(':')[0].trim().toUpperCase();
}

function buildOtherFeatureLink(typeCode, firstSlug, label) {
  const meta = OPTIONAL_FEATURE_META[typeCode];
  const code = meta?.code || (typeCode && typeCode !== 'OTHER' ? typeCode : '');
  const slug = firstSlug || meta?.defaultSlug || '';
  const text = label || meta?.label || 'Options';
  const query = code ? `?type=${code}` : '';
  return `{@other-features ${slug}${query}|${text}}`;
}

function parseOptionalFeatureRef(refStr) {
  const parts = String(refStr || '').split('|');
  const name = parts[0].trim();
  const source = parts[1]?.trim() || '';
  return { name, source, slug: slugify(name) };
}

function inferOptionalFeatureContext(ctx, optionsEntries = []) {
  // 1. Check active subclass optionalfeatureProgression
  const subProg = ctx.subclass?.optionalfeatureProgression?.[0];
  if (subProg?.featureType?.[0]) {
    const code = normalizeFeatureTypeCode(subProg.featureType[0]);
    const meta = OPTIONAL_FEATURE_META[code];
    return {
      code,
      label: subProg.name || meta?.label || 'Options'
    };
  }

  // 2. Check class optionalfeatureProgression or featProgression (for Fighting Styles, etc.)
  const classOptProg = ctx.selectedClass?.optionalfeatureProgression?.[0];
  if (classOptProg?.featureType?.[0]) {
    const code = normalizeFeatureTypeCode(classOptProg.featureType[0]);
    const meta = OPTIONAL_FEATURE_META[code];
    return {
      code,
      label: classOptProg.name || meta?.label || 'Options'
    };
  }

  // 3. Fallback: infer from feature name or option names
  const hint = `${ctx.featureName || ''} ${optionsEntries.map(e => e?.optionalfeature || '').join(' ')}`.toLowerCase();
  if (hint.includes('maneuver')) return { code: 'MV', label: 'Maneuvers' };
  if (hint.includes('arcane shot') || hint.includes('shot') || hint.includes('arrow')) return { code: 'AS', label: 'Arcane Shots' };
  if (hint.includes('rune')) return { code: 'RN', label: 'Runes' };
  if (hint.includes('fighting style')) return { code: 'FS', label: 'Fighting Styles' };
  if (hint.includes('invocation')) return { code: 'EI', label: 'Eldritch Invocations' };
  if (hint.includes('metamagic')) return { code: 'MM', label: 'Metamagic Options' };
  if (hint.includes('infusion')) return { code: 'AI', label: 'Artificer Infusions' };

  return { code: 'OTHER', label: ctx.featureName || 'Options' };
}

/**
 * Rewrites 5etools inline {@tag ...} syntax to match the app's LinkmakerPipe conventions.
 * Uses placeholders so nested tags (e.g. {@i ... {@variantrule ...}}) resolve innermost-first
 * while guaranteeing each tag is converted exactly once.
 */
function convertInlineTags(text, ctx = {}) {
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

  // Expand placeholders back (nested placeholders resolve in reverse order)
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

      // {@filter ...|optionalfeatures|feature type=MV:B...}
      if (page === 'optionalfeatures') {
        const ftMatch = rest.match(/feature type=([^|]+)/i);
        const code = ftMatch ? normalizeFeatureTypeCode(ftMatch[1]) : inferOptionalFeatureContext(ctx).code;
        const firstSlug = ctx.firstOptionSlugByType?.[code] || OPTIONAL_FEATURE_META[code]?.defaultSlug || '';
        return buildOtherFeatureLink(code, firstSlug, label);
      }

      // {@filter Fighting Style feat|feats|category=FS} -> /other-features/...?type=FS
      if (page === 'feats' && /category=FS\b/i.test(rest)) {
        const firstSlug = ctx.firstOptionSlugByType?.FS || OPTIONAL_FEATURE_META.FS.defaultSlug;
        return buildOtherFeatureLink('FS', firstSlug, label);
      }

      // {@filter Epic Boon feat|feats|category=EB} -> {@epic-boon |Epic Boon feat}
      if (page === 'feats' && /category=EB\b/i.test(rest)) {
        return `{@epic-boon |${label}}`;
      }

      // Other filter tags (weapon lists, spell lists, etc.) -> plain text label
      return label;
    }

    case '5etools': {
      const label = parts[0];
      const target = (parts[1] || '').toLowerCase();
      if (target.startsWith('feats')) {
        return `{@feat |${label}}`;
      }
      if (target.startsWith('spells')) {
        return `{@spell |${label}}`;
      }
      if (target.startsWith('items')) {
        return `{@item |${label}}`;
      }
      return label;
    }

    case 'itemProperty': {
      // {@itemProperty AF|XDMG|Ammunition} -> Ammunition
      return parts[2] || parts[0];
    }

    case 'quickref': {
      // {@quickref Cover||3||half cover} -> half cover
      return parts[4] || parts[0];
    }

    case 'book': {
      // {@book chapter 7|XPHB|7} -> chapter 7; {@book Dunamancy Spells|EGW|5|Dunamancy Spells} -> Dunamancy Spells
      return parts[3] || parts[0];
    }

    case 'classFeature':
    case 'subclassFeature':
    case 'subclass': {
      return parts[0];
    }

    case 'object':
    case 'hazard':
    case 'deck':
    case 'table': {
      return parts[2] || parts[0];
    }

    case 'deity': {
      return parts[0];
    }

    case 'note': {
      return `{@i ${rawBody}}`;
    }

    case 'class': {
      // {@class fighter|phb|Battle Master|...} -> {@class fighter|Battle Master}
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
      // 2024 Fighting Style recommendations (e.g. {@feat Defense|XPHB}) live under /other-features?type=FS
      if (ctx.featureName === 'Fighting Style' || ctx.featureName === 'Additional Fighting Style') {
        return buildOtherFeatureLink('FS', slugify(name), display || name);
      }
      // Epic Boons live under /epic-boons
      if (/^Boon of /i.test(name)) {
        return display ? `{@epic-boon ${name}|${display}}` : `{@epic-boon ${name}}`;
      }
      return display ? `{@feat ${name}|${display}}` : `{@feat ${name}}`;
    }

    case 'dice': {
      // 5etools: {@dice roll|displayText|rollLabel} -> keep roll or roll|displayText
      const roll = parts[0];
      const display = parts[1];
      if (display && display !== roll) {
        return `{@dice ${roll}|${display}}`;
      }
      return `{@dice ${roll}}`;
    }

    case 'damage':
    case 'scaledamage':
    case 'scaledice':
    case 'dc':
    case 'hit':
    case 'i':
    case 'b':
    case 'tip':
      // Already compatible with LinkmakerPipe / DndClass
      return rawBody ? `{@${tag} ${rawBody}}` : `{@${tag}}`;

    default: {
      if (STANDARD_SOURCED_TAGS.has(tag)) {
        const name = parts[0];
        const display = parts[2];
        return display ? `{@${tag} ${name}|${display}}` : `{@${tag} ${name}}`;
      }
      // Unknown tag: strip source if 3 parts, otherwise preserve
      if (parts.length >= 3) {
        return `{@${tag} ${parts[0]}|${parts[2]}}`;
      }
      return rawBody ? `{@${tag} ${rawBody}}` : `{@${tag}}`;
    }
  }
}

/**
 * Formats 5etools abilityDc / abilityAttackMod blocks as clean HTML/text strings.
 */
function formatAbilityFormula(entry) {
  const attrs = (entry.attributes || [])
    .map(a => ABILITY_NAMES[String(a).toLowerCase()] || String(a).toUpperCase())
    .join(' or ');

  if (entry.type === 'abilityDc') {
    return `<strong>${entry.name} save DC</strong> = 8 + your proficiency bonus + your ${attrs} modifier`;
  }
  return `<strong>${entry.name} attack modifier</strong> = your proficiency bonus + your ${attrs} modifier`;
}

/**
 * Parses a 5etools subclassFeature reference string into a normalized lookup key.
 * Format: Name|ClassName|ClassSource|SubclassShortName|SubclassSource|Level|FeatureSource
 */
function parseSubclassFeatureRef(ref, defaults = {}) {
  const refStr = typeof ref === 'string' ? ref : ref?.subclassFeature || '';
  const parts = refStr.split('|');
  const name = (parts[0] || '').trim();
  const className = (parts[1] || defaults.className || '').trim();
  const classSource = (parts[2] || 'PHB').trim();
  const subclassShortName = (parts[3] || defaults.subclassShortName || '').trim();
  const subclassSource = (parts[4] || 'PHB').trim();
  const level = Number(parts[5] || 0);
  const source = (parts[6] || subclassSource).trim();
  return { name, className, classSource, subclassShortName, subclassSource, level, source };
}

function subclassFeatureUid(obj, includeSource = true) {
  const base = [
    obj.name,
    obj.className,
    obj.classSource || 'PHB',
    obj.subclassShortName,
    obj.subclassSource || 'PHB',
    obj.level
  ];
  if (includeSource) {
    base.push(obj.source || obj.subclassSource || 'PHB');
  }
  return base.map(v => String(v ?? '').trim().toLowerCase()).join('|');
}

function classFeatureUid(obj, includeSource = true) {
  const base = [
    obj.name,
    obj.className,
    obj.classSource || 'PHB',
    obj.level
  ];
  if (includeSource) {
    base.push(obj.source || obj.classSource || 'PHB');
  }
  return base.map(v => String(v ?? '').trim().toLowerCase()).join('|');
}

function parseClassFeatureRef(ref) {
  const refStr = typeof ref === 'string' ? ref : ref?.classFeature || '';
  const parts = refStr.split('|');
  const name = (parts[0] || '').trim();
  const className = (parts[1] || '').trim();
  const classSource = (parts[2] || 'PHB').trim();
  const level = Number(parts[3] || 0);
  const source = (parts[4] || classSource).trim();
  return { name, className, classSource, level, source };
}

/**
 * Collects the first refOptionalfeature slug per feature type code within a subclass/class
 * so inline {@filter ...|optionalfeatures|...} links can jump directly to a valid first entry.
 */
function collectFirstOptionSlugs(rawFeatures, ctx) {
  const slugs = {};
  const visit = (node, localCtx) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(item => visit(item, localCtx));
      return;
    }
    if (typeof node !== 'object') return;
    if (node.type === 'options' && Array.isArray(node.entries)) {
      const optRefs = node.entries.filter(e => e?.type === 'refOptionalfeature');
      if (optRefs.length > 0) {
        const { code } = inferOptionalFeatureContext(localCtx, optRefs);
        if (code && !slugs[code]) {
          slugs[code] = parseOptionalFeatureRef(optRefs[0].optionalfeature).slug;
        }
      }
    }
    Object.values(node).forEach(v => visit(v, localCtx));
  };
  for (const feat of rawFeatures) {
    visit(feat.entries, { ...ctx, featureName: feat.name });
  }
  return slugs;
}

/**
 * Converts a raw proficiency string (e.g. tools/weapons) into clean plain text
 * since ClassComponent renders weapons/tools with {{ interpolation }} rather than linkmaker.
 */
function stripTagsToPlainText(text, ctx = {}) {
  if (typeof text !== 'string') return String(text ?? '');
  const converted = convertInlineTags(text, ctx);
  return converted
    .replace(/<[^>]+>/g, '')
    .replace(/\{@[\w-]+\s+([^}]+)\}/g, (_m, body) => {
      const parts = body.split('|');
      return parts.length >= 2 ? parts[parts.length - 1] || parts[0] : parts[0];
    });
}

function normalizeProficiencies(rawProf, ctx = {}) {
  if (!rawProf) return undefined;
  const out = {};
  if (Array.isArray(rawProf.armor)) {
    out.armor = rawProf.armor.map(a => convertInlineTags(String(a), ctx));
  }
  if (Array.isArray(rawProf.weapons)) {
    out.weapons = rawProf.weapons.map(w => stripTagsToPlainText(String(w), ctx));
  }
  if (Array.isArray(rawProf.tools)) {
    out.tools = rawProf.tools.map(t => stripTagsToPlainText(String(t), ctx));
  }
  if (Array.isArray(rawProf.skills)) {
    out.skills = rawProf.skills.map(skillEntry => {
      // Bard uses { any: 3 } in raw 5etools, while DndClass expects { any: { count: 3 } }
      if (typeof skillEntry?.any === 'number') {
        return { ...skillEntry, any: { count: skillEntry.any } };
      }
      return skillEntry;
    });
  }
  return out;
}

/**
 * Recursively transforms an array of 5etools entries into the app's clean entry format.
 * - Flattens unnamed { type: "entries" } wrappers
 * - Converts abilityDc / abilityAttackMod into formatted strings
 * - Collapses options/refOptionalfeature blocks into /other-features links
 * - Resolves refClassFeature and nested refSubclassFeature blocks into inline { type: "entries", name, entries }
 * - Converts refFeat and statblock blocks into clean links
 */
function transformEntries(entries, ctx, lookups) {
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
      case 'refClassFeature': {
        const target = lookups.classFeature(entry.classFeature);
        if (!target) {
          console.warn(`  [warn] Unresolved refClassFeature: ${entry.classFeature}`);
          continue;
        }
        if (target.isClassFeatureVariant) {
          continue;
        }
        const nestedEntries = transformEntries(
          target.entries,
          { ...ctx, featureName: target.name },
          lookups
        );
        result.push({
          type: 'entries',
          name: target.name,
          entries: nestedEntries
        });
        break;
      }

      case 'refSubclassFeature': {
        const target = lookups.subclassFeature(entry.subclassFeature);
        if (!target) {
          console.warn(`  [warn] Unresolved refSubclassFeature: ${entry.subclassFeature}`);
          continue;
        }
        if (target.isClassFeatureVariant) {
          continue;
        }
        const nestedEntries = transformEntries(
          target.entries,
          { ...ctx, featureName: target.name },
          lookups
        );
        result.push({
          type: 'entries',
          name: target.name,
          entries: nestedEntries
        });
        break;
      }

      case 'refFeat': {
        const featName = String(entry.feat || '').split('|')[0].trim();
        if (ctx.featureName === 'Fighting Style' || ctx.featureName === 'Additional Fighting Style') {
          result.push(buildOtherFeatureLink('FS', slugify(featName), featName));
        } else {
          result.push(`{@feat ${featName}}`);
        }
        break;
      }

      case 'statblock': {
        const name = entry.name || '';
        const tag = entry.tag || 'creature';
        if (tag === 'item' || tag === 'creature' || tag === 'spell') {
          result.push(`See {@${tag} ${name}}.`);
        } else {
          result.push(`See ${name}.`);
        }
        break;
      }

      case 'options': {
        const subEntries = Array.isArray(entry.entries) ? entry.entries : [];
        const optRefs = subEntries.filter(e => e?.type === 'refOptionalfeature');
        const subFeatRefs = subEntries.filter(e => e?.type === 'refSubclassFeature');

        if (optRefs.length > 0) {
          const { code, label } = inferOptionalFeatureContext(ctx, optRefs);
          const firstRef = parseOptionalFeatureRef(optRefs[0].optionalfeature);
          const link = buildOtherFeatureLink(code, firstRef.slug, label);
          result.push(`See ${link} for the available options.`);
        } else if (subFeatRefs.length > 0) {
          // e.g. TCE Psi Warrior wraps refSubclassFeature inside options
          const inlined = transformEntries(subEntries, ctx, lookups);
          result.push(...inlined);
        } else {
          result.push(...transformEntries(subEntries, ctx, lookups));
        }
        break;
      }

      case 'refOptionalfeature': {
        const parsed = parseOptionalFeatureRef(entry.optionalfeature);
        const { code } = inferOptionalFeatureContext(ctx, [entry]);
        const link = buildOtherFeatureLink(code, parsed.slug, entry.name || parsed.name);
        result.push(link);
        break;
      }

      case 'abilityDc':
      case 'abilityAttackMod': {
        result.push(formatAbilityFormula(entry));
        break;
      }

      case 'entries': {
        const cleanedChildren = transformEntries(entry.entries, ctx, lookups);
        // Flatten unnamed { type: "entries" } wrappers so EntryRenderer never emits stray "<strong>. </strong>"
        if (!entry.name) {
          result.push(...cleanedChildren);
        } else {
          const out = { type: 'entries', name: entry.name, entries: cleanedChildren };
          result.push(out);
        }
        break;
      }

      case 'list': {
        const cleanedItems = transformEntries(entry.items, ctx, lookups);
        result.push({
          type: 'list',
          ...(entry.style ? { style: entry.style } : {}),
          items: cleanedItems
        });
        break;
      }

      case 'item': {
        const out = { type: 'item', name: convertInlineTags(entry.name || '', ctx) };
        if (entry.entry !== undefined) {
          out.entry = convertInlineTags(entry.entry, ctx);
        } else if (Array.isArray(entry.entries)) {
          out.entries = transformEntries(entry.entries, ctx, lookups);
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
          entries: transformEntries(entry.entries, ctx, lookups)
        });
        break;
      }

      case 'quote': {
        const quoteEntries = transformEntries(entry.entries, ctx, lookups);
        if (entry.by) {
          quoteEntries.push(`— ${convertInlineTags(entry.by, ctx)}`);
        }
        result.push({
          type: 'inset',
          entries: quoteEntries
        });
        break;
      }

      default: {
        // Fallback: if an unknown object has entries, flatten them; otherwise warn and keep
        if (Array.isArray(entry.entries)) {
          console.warn(`  [warn] Flattening unhandled entry type "${entry.type}" in "${ctx.featureName || 'unknown'}"`);
          result.push(...transformEntries(entry.entries, ctx, lookups));
        } else {
          console.warn(`  [warn] Unhandled entry type "${entry.type}" in "${ctx.featureName || 'unknown'}"`);
          result.push(entry);
        }
        break;
      }
    }
  }

  return result;
}

function formatTableCell(cell, ctx = {}) {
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

function normalizeTableGroups(groups, ctx = {}) {
  if (!Array.isArray(groups) || groups.length === 0) return undefined;
  return groups.map(group => {
    const rawRows = Array.isArray(group.rows)
      ? group.rows
      : Array.isArray(group.rowsSpellProgression)
        ? group.rowsSpellProgression
        : [];

    const out = {};
    if (group.title) out.title = group.title;
    if (Array.isArray(group.subclasses)) {
      out.subclasses = group.subclasses.map(s => ({
        ...s,
        source: normalizeSource(s.source)
      }));
    }
    out.colLabels = (group.colLabels || []).map(lbl => {
      const str = String(lbl);
      // Preserve {@tip Short|Long Tooltip} for DndClass.parseTableHeaderLabel
      if (/^\{@tip\s/.test(str)) return str;
      return convertInlineTags(str, ctx);
    });
    out.rows = rawRows.map(row =>
      Array.isArray(row) ? row.map(cell => formatTableCell(cell, ctx)) : row
    );
    return out;
  });
}

function normalizeMulticlassing(mc, ctx = {}) {
  if (!mc) return undefined;
  const out = {};
  if (mc.requirements) {
    if (Array.isArray(mc.requirements.or) && mc.requirements.or.length > 0) {
      // Classic Fighter uses { or: [{ str: 13, dex: 13 }] } -> flatten to readable object
      const firstOr = mc.requirements.or[0];
      out.requirements = {
        [Object.keys(firstOr).join(' or ')]: Object.values(firstOr)[0]
      };
    } else {
      out.requirements = mc.requirements;
    }
  }
  if (mc.proficienciesGained) {
    out.proficienciesGained = normalizeProficiencies(mc.proficienciesGained, ctx);
  }
  return out;
}

function selectLatestSubclasses(rawSubclasses, rawClassSource) {
  // Ignore all _copy entries and excluded sources (e.g. Plane Shift)
  const realSubs = (rawSubclasses || []).filter(
    s => !s._copy && !EXCLUDED_SOURCES.has(s.source)
  );
  const isCurrentEdition = s =>
    s.edition === 'one' ||
    s.classSource === 'XPHB' ||
    (rawClassSource && s.classSource === rawClassSource);
  const oneSubs = realSubs.filter(isCurrentEdition);
  const classicSubs = realSubs.filter(s => !isCurrentEdition(s));

  // Build lookup sets for 2024+ subclasses so we skip any older version that was reprinted
  // (5etools reprintedAs uses shortName|className|classSource|source)
  const oneFullKeys = new Set([
    ...oneSubs.map(s => `${s.name}|${s.className}|${s.classSource}|${s.source}`.toLowerCase()),
    ...oneSubs.map(s => `${s.shortName || s.name}|${s.className}|${s.classSource}|${s.source}`.toLowerCase())
  ]);
  const oneShortNames = new Set(oneSubs.map(s => (s.shortName || s.name).toLowerCase()));
  const oneNames = new Set(oneSubs.map(s => s.name.toLowerCase()));

  const keptClassic = classicSubs.filter(s => {
    if (oneShortNames.has((s.shortName || s.name).toLowerCase()) || oneNames.has(s.name.toLowerCase())) {
      return false;
    }
    if (Array.isArray(s.reprintedAs)) {
      for (const rep of s.reprintedAs) {
        const repKey = (typeof rep === 'string' ? rep : rep?.uid || '').toLowerCase();
        if (oneFullKeys.has(repKey)) {
          return false;
        }
        // Also check if reprinted name/shortName matches an included 2024 subclass
        const repName = repKey.split('|')[0];
        if (repName && (oneNames.has(repName) || oneShortNames.has(repName))) {
          return false;
        }
      }
    }
    return true;
  });

  return [
    ...oneSubs.map(s => ({ ...s, _resolvedEdition: '2024' })),
    ...keptClassic.map(s => ({ ...s, _resolvedEdition: '2014' }))
  ].sort((a, b) => a.name.localeCompare(b.name));
}

function convertClassData(raw, legacyClassEntry) {
  const classes = raw.class || [];
  if (classes.length === 0) {
    throw new Error('Input JSON has no "class" array entries.');
  }

  // Prefer 2024 (edition: "one" / source: "XPHB"), fallback to latest entry
  const selectedClass =
    classes.find(c => c.edition === 'one' || c.source === 'XPHB') ||
    classes[classes.length - 1];

  const rawClassSource = selectedClass.source || 'PHB';
  const normalizedClassSource = normalizeSource(rawClassSource);

  // Build feature lookup maps
  const classFeatByFullUid = new Map();
  const classFeatByShortUid = new Map();
  for (const cf of raw.classFeature || []) {
    classFeatByFullUid.set(classFeatureUid(cf, true), cf);
    classFeatByShortUid.set(classFeatureUid(cf, false), cf);
  }

  const subFeatByFullUid = new Map();
  const subFeatByShortUid = new Map();
  for (const sf of raw.subclassFeature || []) {
    subFeatByFullUid.set(subclassFeatureUid(sf, true), sf);
    subFeatByShortUid.set(subclassFeatureUid(sf, false), sf);
  }

  const lookupClassFeature = ref => {
    const parsed = parseClassFeatureRef(ref);
    return (
      classFeatByFullUid.get(classFeatureUid(parsed, true)) ||
      classFeatByShortUid.get(classFeatureUid(parsed, false))
    );
  };

  const lookupSubclassFeature = (ref, defaults = {}) => {
    const parsed = parseSubclassFeatureRef(ref, defaults);
    return (
      subFeatByFullUid.get(subclassFeatureUid(parsed, true)) ||
      subFeatByShortUid.get(subclassFeatureUid(parsed, false))
    );
  };

  const baseLookups = {
    classFeature: lookupClassFeature,
    subclassFeature: r => lookupSubclassFeature(r)
  };

  // Pre-scan optional feature slugs for the class so inline {@filter ...} tags resolve cleanly
  const matchingRawClassFeats = (raw.classFeature || []).filter(
    cf => (cf.classSource || 'PHB') === rawClassSource && !cf.isClassFeatureVariant
  );
  const classFirstOptionSlugs = collectFirstOptionSlugs(matchingRawClassFeats, {
    selectedClass
  });

  // Extract ordered classFeatures
  const cleanedClassFeatures = [];
  const seenClassFeatureKeys = new Set();

  for (const ref of selectedClass.classFeatures || []) {
    const parsed = parseClassFeatureRef(ref);
    const feat =
      classFeatByFullUid.get(classFeatureUid(parsed, true)) ||
      classFeatByShortUid.get(classFeatureUid(parsed, false));

    if (!feat || feat.isClassFeatureVariant) {
      continue;
    }

    const dedupeKey = `${feat.level}|${feat.name}`;
    if (seenClassFeatureKeys.has(dedupeKey)) {
      continue;
    }
    seenClassFeatureKeys.add(dedupeKey);

    const ctx = {
      selectedClass,
      featureName: feat.name,
      firstOptionSlugByType: classFirstOptionSlugs
    };

    cleanedClassFeatures.push({
      name: feat.name,
      source: normalizeSource(feat.source),
      ...(feat.page !== undefined ? { page: feat.page } : {}),
      className: feat.className,
      classSource: normalizedClassSource,
      level: feat.level,
      entries: transformEntries(feat.entries, ctx, baseLookups)
    });
  }

  // Select latest subclasses (2024+ plus non-reprinted 2014 fallbacks)
  const keptSubclasses = selectLatestSubclasses(raw.subclass, rawClassSource);

  // Build legacy subclass map so we can optionally carry over custom subclassTableGroups
  const legacySubByShortName = new Map(
    (legacyClassEntry?.subclass || []).map(s => [(s.shortName || s.name).toLowerCase(), s])
  );

  const cleanedSubclasses = [];
  const cleanedSubclassFeatures = [];

  for (const sub of keptSubclasses) {
    const rawSubClassSource = sub.classSource || 'PHB';
    const rawSubSource = sub.source || 'PHB';
    const normalizedSubSource = normalizeSource(rawSubSource);
    const subDefaults = {
      className: sub.className,
      subclassShortName: sub.shortName || sub.name
    };

    // Gather all raw features belonging to this subclass so we can pre-scan first option slugs
    const rawSubFeats = (raw.subclassFeature || []).filter(
      sf =>
        sf.subclassShortName === (sub.shortName || sub.name) &&
        (sf.subclassSource || 'PHB') === rawSubSource &&
        (sf.classSource || 'PHB') === rawSubClassSource
    );
    const subFirstOptionSlugs = {
      ...classFirstOptionSlugs,
      ...collectFirstOptionSlugs(rawSubFeats, { selectedClass, subclass: sub })
    };

    const subCtxBase = {
      selectedClass,
      subclass: sub,
      firstOptionSlugByType: subFirstOptionSlugs
    };

    // Normalize subclassTableGroups (falling back to legacy custom tables if raw has none)
    let tableGroups = normalizeTableGroups(sub.subclassTableGroups, subCtxBase);
    if (!tableGroups) {
      const legacySub = legacySubByShortName.get((sub.shortName || sub.name).toLowerCase());
      if (legacySub?.subclassTableGroups?.length) {
        tableGroups = legacySub.subclassTableGroups;
      }
    }

    const cleanedSub = {
      name: sub.name,
      shortName: sub.shortName || sub.name,
      source: normalizedSubSource,
      edition: sub._resolvedEdition || '2024',
      className: sub.className,
      classSource: normalizedClassSource,
      ...(sub.page !== undefined ? { page: sub.page } : {}),
      ...(sub.spellcastingAbility ? { spellcastingAbility: sub.spellcastingAbility } : {}),
      ...(sub.casterProgression ? { casterProgression: sub.casterProgression } : {}),
      ...(sub.cantripProgression ? { cantripProgression: sub.cantripProgression } : {}),
      ...(sub.preparedSpellsProgression ? { preparedSpellsProgression: sub.preparedSpellsProgression } : {}),
      ...(sub.spellsKnownProgression ? { spellsKnownProgression: sub.spellsKnownProgression } : {}),
      ...(sub.additionalSpells ? { additionalSpells: sub.additionalSpells } : {}),
      ...(tableGroups ? { subclassTableGroups: tableGroups } : {})
    };
    cleanedSubclasses.push(cleanedSub);

    // Determine starting level for this subclass (usually 3, sometimes 1 or 2)
    const parsedRefs = (sub.subclassFeatures || []).map(ref => parseSubclassFeatureRef(ref, subDefaults));
    const startLevel = parsedRefs.length > 0 ? Math.min(...parsedRefs.map(r => r.level)) : 3;

    const subLookups = {
      classFeature: lookupClassFeature,
      subclassFeature: r => lookupSubclassFeature(r, subDefaults)
    };

    const emittedKeys = new Set();

    for (const ref of sub.subclassFeatures || []) {
      const feat = lookupSubclassFeature(ref, subDefaults);
      if (!feat || feat.isClassFeatureVariant) {
        continue;
      }

      const featKey = `${feat.level}|${feat.name}`;
      if (emittedKeys.has(featKey)) {
        continue;
      }
      emittedKeys.add(featKey);

      const isIntro =
        feat.level === startLevel &&
        (feat.name === sub.name || feat.name === (sub.shortName || sub.name));

      if (isIntro) {
        // Split top-level refSubclassFeature stubs out of the intro into sibling header: 1 features
        const introRawEntries = [];
        const directChildRefs = [];

        for (const entry of feat.entries || []) {
          if (entry && typeof entry === 'object' && entry.type === 'refSubclassFeature') {
            directChildRefs.push(entry.subclassFeature);
          } else {
            introRawEntries.push(entry);
          }
        }

        cleanedSubclassFeatures.push({
          name: feat.name,
          source: normalizeSource(feat.source),
          ...(feat.page !== undefined ? { page: feat.page } : {}),
          className: feat.className,
          classSource: normalizedClassSource,
          subclassShortName: feat.subclassShortName,
          subclassSource: normalizedSubSource,
          level: feat.level,
          entries: transformEntries(
            introRawEntries,
            { ...subCtxBase, featureName: feat.name },
            subLookups
          )
        });

        for (const childRef of directChildRefs) {
          const child = lookupSubclassFeature(childRef, subDefaults);
          if (!child || child.isClassFeatureVariant) {
            continue;
          }
          const childKey = `${child.level}|${child.name}`;
          if (emittedKeys.has(childKey)) {
            continue;
          }
          emittedKeys.add(childKey);

          cleanedSubclassFeatures.push({
            name: child.name,
            source: normalizeSource(child.source),
            ...(child.page !== undefined ? { page: child.page } : {}),
            className: child.className,
            classSource: normalizedClassSource,
            subclassShortName: child.subclassShortName,
            subclassSource: normalizedSubSource,
            level: child.level,
            header: 1,
            ...(child.consumes ? { consumes: child.consumes } : {}),
            entries: transformEntries(
              child.entries,
              { ...subCtxBase, featureName: child.name },
              subLookups
            )
          });
        }
      } else {
        cleanedSubclassFeatures.push({
          name: feat.name,
          source: normalizeSource(feat.source),
          ...(feat.page !== undefined ? { page: feat.page } : {}),
          className: feat.className,
          classSource: normalizedClassSource,
          subclassShortName: feat.subclassShortName,
          subclassSource: normalizedSubSource,
          level: feat.level,
          header: feat.level === startLevel ? 1 : 2,
          ...(feat.consumes ? { consumes: feat.consumes } : {}),
          entries: transformEntries(
            feat.entries,
            { ...subCtxBase, featureName: feat.name },
            subLookups
          )
        });
      }
    }
  }

  // Clean startingProficiencies (strip tags from weapons/tools, normalize Bard { any: 3 })
  const startingProficiencies = normalizeProficiencies(selectedClass.startingProficiencies, {
    selectedClass
  });

  // Clean startingEquipment inline tags
  let startingEquipment;
  if (selectedClass.startingEquipment) {
    const se = {};
    if (Array.isArray(selectedClass.startingEquipment.entries)) {
      se.entries = selectedClass.startingEquipment.entries.map(e =>
        convertInlineTags(e, { selectedClass })
      );
    }
    if (Array.isArray(selectedClass.startingEquipment.default)) {
      se.default = selectedClass.startingEquipment.default.map(e =>
        convertInlineTags(e, { selectedClass })
      );
    }
    if (selectedClass.startingEquipment.goldAlternative) {
      se.goldAlternative = convertInlineTags(selectedClass.startingEquipment.goldAlternative, {
        selectedClass
      });
    }
    if (selectedClass.startingEquipment.defaultData) {
      se.defaultData = selectedClass.startingEquipment.defaultData;
    }
    startingEquipment = se;
  }

  const classTableGroups = normalizeTableGroups(selectedClass.classTableGroups, { selectedClass });
  const fluff = selectedClass.fluff || legacyClassEntry?.class?.[0]?.fluff;

  const cleanedClass = {
    name: selectedClass.name,
    ...(fluff ? { fluff } : {}),
    source: normalizedClassSource,
    ...(selectedClass.page !== undefined ? { page: selectedClass.page } : {}),
    ...(selectedClass.primaryAbility ? { primaryAbility: selectedClass.primaryAbility } : {}),
    hd: selectedClass.hd,
    proficiency: selectedClass.proficiency,
    ...(selectedClass.spellcastingAbility
      ? { spellcastingAbility: selectedClass.spellcastingAbility }
      : {}),
    ...(selectedClass.casterProgression
      ? { casterProgression: selectedClass.casterProgression }
      : {}),
    ...(selectedClass.cantripProgression
      ? { cantripProgression: selectedClass.cantripProgression }
      : {}),
    ...(selectedClass.featProgression ? { featProgression: selectedClass.featProgression } : {}),
    ...(startingProficiencies ? { startingProficiencies } : {}),
    ...(startingEquipment ? { startingEquipment } : {}),
    ...(selectedClass.multiclassing
      ? { multiclassing: normalizeMulticlassing(selectedClass.multiclassing, { selectedClass }) }
      : {}),
    ...(classTableGroups ? { classTableGroups } : {}),
    subclassTitle: selectedClass.subclassTitle || 'Subclasses'
  };

  return {
    class: [cleanedClass],
    subclass: cleanedSubclasses,
    classFeature: cleanedClassFeatures,
    subclassFeature: cleanedSubclassFeatures
  };
}

function parseArgs(argv) {
  const opts = {
    inDir: DEFAULT_IN_DIR,
    outDir: DEFAULT_OUT_DIR,
    mergeLegacy: true,
    files: []
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--in' && argv[i + 1]) {
      opts.inDir = path.resolve(argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (arg === '--no-merge') {
      opts.mergeLegacy = false;
    } else if (!arg.startsWith('--')) {
      opts.files.push(arg);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(opts.inDir)) {
    console.error(`Input directory not found: ${opts.inDir}`);
    process.exit(1);
  }

  let legacyByName = new Map();
  if (opts.mergeLegacy && fs.existsSync(DEFAULT_LEGACY_PATH)) {
    const legacyList = JSON.parse(fs.readFileSync(DEFAULT_LEGACY_PATH, 'utf8'));
    legacyByName = new Map(
      legacyList.map(entry => [String(entry.class?.[0]?.name || '').toLowerCase(), entry])
    );
  }

  const allJsonFiles = fs
    .readdirSync(opts.inDir)
    .filter(f => f.endsWith('.json') && f !== 'index.json')
    .sort();

  const targetFiles =
    opts.files.length > 0
      ? opts.files.map(f => (f.endsWith('.json') ? f : `${f}.json`))
      : allJsonFiles;

  if (targetFiles.length === 0) {
    console.log(`No .json files found in ${opts.inDir}`);
    return;
  }

  fs.mkdirSync(opts.outDir, { recursive: true });

  const indexEntries = [];

  for (const file of targetFiles) {
    const inPath = path.join(opts.inDir, file);
    if (!fs.existsSync(inPath)) {
      console.error(`File not found: ${inPath}`);
      process.exitCode = 1;
      continue;
    }

    const raw = JSON.parse(fs.readFileSync(inPath, 'utf8'));
    const className = raw.class?.[0]?.name || path.basename(file, '.json');
    const legacyEntry = legacyByName.get(String(className).toLowerCase());

    const converted = convertClassData(raw, legacyEntry);
    const outPath = path.join(opts.outDir, file);
    fs.writeFileSync(outPath, JSON.stringify(converted, null, 2) + '\n', 'utf8');

    const cls = converted.class[0];
    indexEntries.push({
      id: slugify(cls.name),
      name: cls.name,
      source: cls.source,
      file
    });

    console.log(
      `Converted ${file} -> ${cls.name} (${cls.source}): ` +
        `${converted.subclass.length} subclasses, ` +
        `${converted.classFeature.length} class features, ` +
        `${converted.subclassFeature.length} subclass features`
    );
  }

  // Rebuild index.json from all converted class files in outDir
  const allOutFiles = fs
    .readdirSync(opts.outDir)
    .filter(f => f.endsWith('.json') && f !== 'index.json')
    .sort();

  const fullIndex = allOutFiles.map(file => {
    const data = JSON.parse(fs.readFileSync(path.join(opts.outDir, file), 'utf8'));
    const cls = data.class?.[0] || {};
    return {
      name: cls.name || path.basename(file, '.json'),
      source: cls.source || '',
      file
    };
  });

  const indexPath = path.join(opts.outDir, 'index.json');
  fs.writeFileSync(indexPath, JSON.stringify(fullIndex, null, 2) + '\n', 'utf8');
  console.log(`Updated ${path.relative(ROOT_DIR, indexPath)} (${fullIndex.length} class(es))`);
}

main();
