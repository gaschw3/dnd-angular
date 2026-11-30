import { commonFeatures } from './consts';
import { slugify } from 'src/app/shared/helpers/slug';
import { joinWithOr, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from 'src/app/shared/change-badge/change-badge.component';
import { Entry } from './entry';

// One class file from 2026/classes/...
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

export class ClassFeature {
  className: string;
  classSource: string;
  entries: Entry[];
  level: number;
  name: string;
  id: string;
  source: string;

  subclassShortName: string;
  subclassSource: string;
  header: number;
  cost: string;
  change?: ChangeType;
  changeNote?: string;
  // used for the subclass only checkbox
  grantsSubclassFeature: boolean;

  constructor(feat: RawClassFeature) {
    this.className = feat.className;
    this.classSource = feat.classSource;
    this.entries = feat.entries;
    this.level = feat.level;
    this.name = feat.name;
    this.source = feat.source;

    this.subclassShortName = feat.subclassShortName ? feat.subclassShortName : '';
    this.subclassSource = feat.subclassSource ? feat.subclassSource : '';
    const baseId = slugify(this.name);
    this.id = this.subclassShortName ? `${slugify(this.subclassShortName)}-${baseId}` : baseId;
    this.header = feat.header ? feat.header : 0;
    this.cost = feat.cost ? feat.cost : '';
    this.change = normalizeChangeType(feat.change);
    this.changeNote = feat.changeNote;
    this.grantsSubclassFeature = !this.subclassShortName && /\bsubclass( feature)?$/i.test(this.name);
  }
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

export class ClassMulticlass {
  requirements: string;
  proficiencies: Proficiencies;

  constructor(mc: NonNullable<RawClass['multiclassing']>) {
    const reqArr = [];
    if (mc.requirements) {
      for (const [key, value] of Object.entries(mc.requirements)) {
        reqArr.push(`${key.toUpperCase()} ${value}`);
      }
      this.requirements = reqArr.join(', ');
    } else {
      this.requirements =
        'To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your current classes.';
    }
    if (mc.proficienciesGained) {
      this.proficiencies = new Proficiencies(mc.proficienciesGained, '');
    } else {
      //some multiclasses provide no extra proficiencies
      this.proficiencies = new Proficiencies({}, '');
    }
  }
}

export class Proficiencies {
  armor?: string;
  skills?: string;
  weapons?: string;
  tools?: string;

  constructor(prof: RawProficiencies, fallback: string) {
    this.armor = prof.armor ? prof.armor.join(', ') : fallback;
    const skills = prof.skills?.[0];
    if (skills?.any) {
      this.skills = `Choose any ${skills.any.count}`;
    } else {
      this.skills = skills?.choose
        ? `Choose ${skills.choose.count} from ${skills.choose.from.join(', ')}`
        : fallback;
    }
    this.weapons = prof.weapons ? prof.weapons.join(', ') : fallback;
    this.tools = prof.tools ? prof.tools.join(', ') : fallback;
  }
}

export class DndClass {
  cantripProgression?: number[];
  casterProgression?: string;
  levelTable: string[][];
  subclassTableColumns: SubclassTableColumn[];
  classTableGroups: ClassTableGroup[];
  subclassTableGroups: ClassTableGroup[];
  fluff?: ClassFluff;
  hd: string; // {face: 8, number: 1}
  hdNumber: number;
  hdFaces: number;
  hpAtFirstLevel: string;
  hpAtHigherLevels: string;
  multiclassing: ClassMulticlass;
  name: string;
  id: string;
  preparedSpells: string; // "<$level$> + <$wis_mod$>"
  primaryAbility: string;
  saves: string; // ['wis', 'cha']
  source: string;
  spellcastingAbility?: string;
  startingEquipment: string[];
  startingEquipmentEntries: string[];
  startingGold: string;
  startingProficiencies: Proficiencies;
  subclassTitle: string;

  classFeature: ClassFeature[] = [];
  subclass: Subclass[]; // data order; drives the level table's subclass columns
  subclassesByName: Subclass[]; // for pickers
  subclassFeature: ClassFeature[] = [];

  constructor(classJson: RawClassFile) {
    const currClass = classJson.class[0];
    this.name = currClass.name;
    this.id = slugify(currClass.name);
    this.cantripProgression = currClass.cantripProgression;
    this.casterProgression = currClass.casterProgression;
    this.fluff = currClass.fluff?.[0];
    this.hdNumber = currClass.hd?.number ?? 1;
    this.hdFaces = currClass.hd?.faces ?? 8;
    this.hd = `${this.hdNumber}d${this.hdFaces}`;
    const maxHp = this.hdNumber * this.hdFaces;
    const avgHp = this.hdNumber * (Math.floor(this.hdFaces / 2) + 1);
    this.hpAtFirstLevel = `${maxHp} + CON`;
    this.hpAtHigherLevels = `${this.hd} (or ${avgHp}) + CON`;
    this.primaryAbility = formatPrimaryAbility(currClass.primaryAbility);

    this.multiclassing = new ClassMulticlass(currClass.multiclassing || {});
    this.saves = (currClass.proficiency || []).join(', ').toUpperCase(); // ['wis', 'cha']
    this.source = currClass.source;
    this.spellcastingAbility = currClass.spellcastingAbility;
    this.startingEquipment = currClass.startingEquipment?.default || [];
    this.startingEquipmentEntries = currClass.startingEquipment?.entries || [];
    this.startingGold = currClass.startingEquipment?.goldAlternative || '';
    this.startingProficiencies = new Proficiencies(currClass.startingProficiencies || {}, 'none');
    this.subclassTitle = currClass.subclassTitle || 'Subclasses';

    (classJson.classFeature || []).forEach(inFeat => this.classFeature.push(new ClassFeature(inFeat)));
    this.subclass = classJson.subclass || [];
    this.subclassesByName = [...this.subclass].sort((a, b) => a.name.localeCompare(b.name));
    (classJson.subclassFeature || []).forEach(inFeat => this.subclassFeature.push(new ClassFeature(inFeat)));
    deduplicateFeatureIds([...this.classFeature, ...this.subclassFeature]);

    //create levelTable[][] from JSON.classTableGroups
    //all classes start with the same 3 columns
    this.levelTable = JSON.parse(JSON.stringify(commonFeatures)); //this is some goofy javascript witchcraft, 2D arrays get shallow copied in 95% of the normal scenarios I would use, this makes a deep copy to reset it for each new class.
    this.classTableGroups = currClass.classTableGroups || [];
    for (const group of this.classTableGroups) {
      this.levelTable[0] = this.levelTable[0].concat(group.colLabels ?? []);
      (group.rows ?? []).forEach((row, j) => {
        this.levelTable[j + 1] = this.levelTable[j + 1].concat(row.map(String));
      });
    }

    this.subclassTableGroups = currClass.subclassTableGroups || [];
    this.subclassTableColumns = [
      ...extractSubclassTableColumns(this.subclassTableGroups),
      ...this.subclass.flatMap(sub => extractSubclassTableColumns(sub.subclassTableGroups, sub.shortName))
    ];
  }
}

function deduplicateFeatureIds(features: ClassFeature[]): void {
  const counts = new Map<string, number>();
  for (const feat of features) {
    counts.set(feat.id, (counts.get(feat.id) ?? 0) + 1);
  }

  // Append -lv<level> to repeated features (e.g. Ability Score Improvement) so DOM anchors stay unique
  const seen = new Set<string>();
  for (const feat of features) {
    let candidate = (counts.get(feat.id) ?? 0) > 1 ? `${feat.id}-lv${feat.level}` : feat.id;
    if (seen.has(candidate)) {
      let suffix = 2;
      while (seen.has(`${candidate}-${suffix}`)) {
        suffix++;
      }
      candidate = `${candidate}-${suffix}`;
    }
    feat.id = candidate;
    seen.add(candidate);
  }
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

      // Support class-level legacy format ("PsiWarrior|Psi Die Size")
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
