import { joinWithOr, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { slugify } from 'src/app/shared/helpers/text';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

// one class file from 2026/classes/
export interface RawClassFile {
  class: RawClass[];
  classFeature?: RawClassFeature[];
  subclass?: Subclass[];
  subclassFeature?: RawClassFeature[];
}

export interface RawClass {
  name: string;
  source: string;
  hd?: { number: number; faces: number };
  primaryAbility?: Record<string, boolean>[];
  proficiency?: string[];
  spellcastingAbility?: string;
  casterProgression?: string;
  cantripProgression?: number[];
  startingProficiencies?: RawProficiencies;
  startingEquipment?: { default?: string[]; entries?: string[]; goldAlternative?: string };
  multiclassing?: { requirements?: Record<string, number>; proficienciesGained?: RawProficiencies };
  classTableGroups?: ClassTableGroup[];
  subclassTableGroups?: ClassTableGroup[];
  subclassTitle?: string;
  fluff?: ClassFluff[];
}

export interface RawClassFeature {
  name: string;
  source: string;
  className: string;
  classSource: string;
  level: number;
  entries: Entry[];
  subclassShortName?: string;
  subclassSource?: string;
  header?: number;
  cost?: string;
  change?: string;
  changeNote?: string;
}

export interface RawProficiencies {
  armor?: string[];
  weapons?: string[];
  tools?: string[];
  skills?: { any?: { count: number }; choose?: { count: number; from: string[] } }[];
}

export interface ClassTableGroup {
  title?: string;
  colLabels?: string[];
  rows?: (string | number)[][];
  rowsSpellProgression?: (string | number)[][];
}

export interface ClassFluff {
  name?: string;
  type?: string;
  entries?: Entry[];
}

export interface SubclassTableColumn {
  subclassKey: string;
  label: string;
  tooltip?: string;
  rows: string[];
}

export interface ClassFeature {
  id: string; // unique on the page; used as the feature's anchor
  name: string;
  source: string;
  className: string;
  classSource: string;
  level: number;
  entries: Entry[];
  subclassShortName: string; // empty for class features
  subclassSource: string;
  header: number;
  cost: string;
  change?: ChangeType;
  changeNote?: string;
  grantsSubclassFeature: boolean; // a "Subclass Feature" placeholder; kept by the subclass-only switch
}

export type SubclassEdition = '2024' | '2014' | 'brew';

export interface Subclass {
  additionalSpells?: unknown[];
  className: string;
  classSource: string;
  edition?: SubclassEdition;
  name: string;
  shortName: string;
  subclassTableGroups?: ClassTableGroup[];
  source: string;
}

export interface Proficiencies {
  armor: string;
  weapons: string;
  tools: string;
  skills: string;
}

export interface ClassMulticlass {
  requirements: string;
  proficiencies: Proficiencies;
}

export interface DndClass {
  id: string;
  name: string;
  source: string;
  fluff?: ClassFluff;
  hd: string; // e.g. '1d8'
  hdNumber: number;
  hdFaces: number;
  hpAtFirstLevel: string;
  hpAtHigherLevels: string;
  primaryAbility: string;
  saves: string; // e.g. 'WIS, CHA'
  spellcastingAbility?: string;
  startingProficiencies: Proficiencies;
  startingEquipment: string[];
  startingEquipmentEntries: string[];
  startingGold: string;
  multiclassing: ClassMulticlass;
  subclassTitle: string;
  levelTable: string[][]; // header row first, then levels 1-20
  subclassTableColumns: SubclassTableColumn[];
  classFeature: ClassFeature[];
  subclass: Subclass[]; // data order; drives the level table's subclass columns
  subclassesByName: Subclass[]; // for pickers
  subclassFeature: ClassFeature[];
}

const BASE_LEVEL_TABLE: readonly (readonly string[])[] = [
  ['Level', 'Proficiency', 'Features'],
  ['1', '+2', 'features'],
  ['2', '+2', 'features'],
  ['3', '+2', 'features'],
  ['4', '+2', 'features'],
  ['5', '+3', 'features'],
  ['6', '+3', 'features'],
  ['7', '+3', 'features'],
  ['8', '+3', 'features'],
  ['9', '+4', 'features'],
  ['10', '+4', 'features'],
  ['11', '+4', 'features'],
  ['12', '+4', 'features'],
  ['13', '+5', 'features'],
  ['14', '+5', 'features'],
  ['15', '+5', 'features'],
  ['16', '+5', 'features'],
  ['17', '+6', 'features'],
  ['18', '+6', 'features'],
  ['19', '+6', 'features'],
  ['20', '+6', 'features']
];

const DEFAULT_MULTICLASS_REQUIREMENTS =
  'To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your current classes.';

export function normalizeClass(file: RawClassFile): DndClass {
  const raw = file.class[0];
  const hdNumber = raw.hd?.number ?? 1;
  const hdFaces = raw.hd?.faces ?? 8;
  const hd = `${hdNumber}d${hdFaces}`;
  const avgHp = hdNumber * (Math.floor(hdFaces / 2) + 1);

  const subclass = file.subclass ?? [];
  const classFeatures = (file.classFeature ?? []).map(normalizeClassFeature);
  const subclassFeatures = (file.subclassFeature ?? []).map(normalizeClassFeature);
  const features = withUniqueIds([...classFeatures, ...subclassFeatures]);

  return {
    id: slugify(raw.name),
    name: raw.name,
    source: raw.source,
    fluff: raw.fluff?.[0],
    hd,
    hdNumber,
    hdFaces,
    hpAtFirstLevel: `${hdNumber * hdFaces} + CON`,
    hpAtHigherLevels: `${hd} (or ${avgHp}) + CON`,
    primaryAbility: formatPrimaryAbility(raw.primaryAbility),
    saves: (raw.proficiency ?? []).join(', ').toUpperCase(),
    spellcastingAbility: raw.spellcastingAbility,
    startingProficiencies: formatProficiencies(raw.startingProficiencies ?? {}, 'none'),
    startingEquipment: raw.startingEquipment?.default ?? [],
    startingEquipmentEntries: raw.startingEquipment?.entries ?? [],
    startingGold: raw.startingEquipment?.goldAlternative ?? '',
    multiclassing: formatMulticlassing(raw.multiclassing ?? {}),
    subclassTitle: raw.subclassTitle || 'Subclasses',
    levelTable: buildLevelTable(raw.classTableGroups ?? []),
    subclassTableColumns: [
      ...extractSubclassTableColumns(raw.subclassTableGroups ?? []),
      ...subclass.flatMap(sub => extractSubclassTableColumns(sub.subclassTableGroups, sub.shortName))
    ],
    classFeature: features.slice(0, classFeatures.length),
    subclass,
    subclassesByName: [...subclass].sort((a, b) => a.name.localeCompare(b.name)),
    subclassFeature: features.slice(classFeatures.length)
  };
}

export function normalizeClassFeature(raw: RawClassFeature): ClassFeature {
  const subclassShortName = raw.subclassShortName ?? '';
  const baseId = slugify(raw.name);
  return {
    id: subclassShortName ? `${slugify(subclassShortName)}-${baseId}` : baseId,
    name: raw.name,
    source: raw.source,
    className: raw.className,
    classSource: raw.classSource,
    level: raw.level,
    entries: raw.entries,
    subclassShortName,
    subclassSource: raw.subclassSource ?? '',
    header: raw.header ?? 0,
    cost: raw.cost ?? '',
    change: normalizeChangeType(raw.change),
    changeNote: raw.changeNote,
    grantsSubclassFeature: !subclassShortName && /\bsubclass( feature)?$/i.test(raw.name)
  };
}

function formatProficiencies(raw: RawProficiencies, fallback: string): Proficiencies {
  const skills = raw.skills?.[0];
  let skillText = fallback;
  if (skills?.any) {
    skillText = `Choose any ${skills.any.count}`;
  } else if (skills?.choose) {
    skillText = `Choose ${skills.choose.count} from ${skills.choose.from.join(', ')}`;
  }
  return {
    armor: raw.armor?.join(', ') ?? fallback,
    weapons: raw.weapons?.join(', ') ?? fallback,
    tools: raw.tools?.join(', ') ?? fallback,
    skills: skillText
  };
}

// some classes grant no extra proficiencies when multiclassing into them
function formatMulticlassing(raw: NonNullable<RawClass['multiclassing']>): ClassMulticlass {
  return {
    requirements: raw.requirements
      ? Object.entries(raw.requirements)
          .map(([ability, score]) => `${ability.toUpperCase()} ${score}`)
          .join(', ')
      : DEFAULT_MULTICLASS_REQUIREMENTS,
    proficiencies: formatProficiencies(raw.proficienciesGained ?? {}, '')
  };
}

// every class starts with the level, proficiency and features columns, then adds its own
function buildLevelTable(groups: ClassTableGroup[]): string[][] {
  const table = BASE_LEVEL_TABLE.map(row => [...row]);
  for (const group of groups) {
    table[0].push(...(group.colLabels ?? []));
    (group.rows ?? []).forEach((row, index) => table[index + 1].push(...row.map(String)));
  }
  return table;
}

// repeated features (e.g. Ability Score Improvement) get -lv<level> so DOM anchors stay unique
function withUniqueIds(features: ClassFeature[]): ClassFeature[] {
  const counts = new Map<string, number>();
  for (const feature of features) {
    counts.set(feature.id, (counts.get(feature.id) ?? 0) + 1);
  }

  const seen = new Set<string>();
  return features.map(feature => {
    let id = (counts.get(feature.id) ?? 0) > 1 ? `${feature.id}-lv${feature.level}` : feature.id;
    if (seen.has(id)) {
      let suffix = 2;
      while (seen.has(`${id}-${suffix}`)) {
        suffix++;
      }
      id = `${id}-${suffix}`;
    }
    seen.add(id);
    return { ...feature, id };
  });
}

function extractSubclassTableColumns(groups: ClassTableGroup[] | undefined, subclassShortName?: string): SubclassTableColumn[] {
  if (!Array.isArray(groups) || groups.length === 0) {
    return [];
  }

  const columns: SubclassTableColumn[] = [];
  for (const group of groups) {
    const labels: string[] = Array.isArray(group.colLabels) ? group.colLabels : [];
    const rawRows: (string | number)[][] = Array.isArray(group.rows)
      ? group.rows
      : Array.isArray(group.rowsSpellProgression)
        ? group.rowsSpellProgression
        : [];

    labels.forEach((rawHeader, colIdx) => {
      let subclassKey = subclassShortName || '';
      let rawLabel = String(rawHeader ?? '');

      // class-level legacy format: "PsiWarrior|Psi Die Size"
      if (!subclassKey && rawLabel.includes('|') && !rawLabel.includes('{@')) {
        const [prefix, rest] = rawLabel.split('|');
        subclassKey = prefix.trim();
        rawLabel = (rest || prefix).trim();
      }

      if (!subclassKey) {
        return;
      }

      const { label, tooltip } = parseTableHeaderLabel(rawLabel, subclassKey, group.title);
      const rows = rawRows.map(row => formatTableCellValue(row?.[colIdx]));
      columns.push({ subclassKey, label, tooltip, rows });
    });
  }

  return columns;
}

function parseTableHeaderLabel(
  rawLabel: string,
  subclassName: string,
  groupTitle?: string
): { label: string; tooltip?: string } {
  const tipMatch = rawLabel.match(/^\{@tip\s+([^|}]+)\|([^}]+)\}$/);
  if (tipMatch) {
    return { label: tipMatch[1].trim(), tooltip: tipMatch[2].trim() };
  }
  const cleanLabel = toPlainSearchText(rawLabel).trim();
  const tooltip = groupTitle ? `${subclassName} — ${groupTitle}` : subclassName;
  return { label: cleanLabel, tooltip };
}

function formatTableCellValue(value: unknown): string {
  if (value === undefined || value === null || String(value) === '0') {
    return '—';
  }
  const text = toPlainSearchText(String(value)).trim();
  return text || '—';
}

function formatPrimaryAbility(primaryAbility?: Record<string, boolean>[]): string {
  if (!Array.isArray(primaryAbility) || primaryAbility.length === 0) {
    return '';
  }
  return joinWithOr(
    primaryAbility
      .map(group =>
        Object.entries(group)
          .filter(([, enabled]) => Boolean(enabled))
          .map(([ability]) => ability.toUpperCase())
          .join(' & ')
      )
      .filter(Boolean)
  );
}
