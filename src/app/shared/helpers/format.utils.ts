import { transformLinks } from './linkmaker';

const ENTRY_TEXT_KEYS = [
  'name',
  'caption',
  'entry',
  'entries',
  'items',
  'colLabels',
  'rows',
  'roll',
  'column',
  'column2',
  'headerEntries',
  'footerEntries',
  'spells'
] as const;

const WORD_RE = /[\p{L}\p{N}']+/gu;
const TITLE_CASE_EXCEPTIONS = new Set(['a', 'and', 'an', 'of', 'or', 'the', 'but', 'not', 'for']);

export function capitalize(value: string | null | undefined): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
}

// like Angular's TitleCasePipe, but keeps apostrophes inside a word ("artisan's" -> "Artisan's")
export function titleCase(value: string | null | undefined, keepMinorWordsLower = false): string {
  let index = 0;
  return (value ?? '').replace(WORD_RE, word => {
    const lower = word.toLowerCase();
    const isFirst = index++ === 0;
    if (keepMinorWordsLower && !isFirst && TITLE_CASE_EXCEPTIONS.has(lower)) {
      return lower;
    }
    return capitalize(lower);
  });
}

export function titlecaseExcept(value: string | null | undefined): string {
  return titleCase(value, true);
}

// formats a list as "a", "a or b", or "a, b or c"
export function joinWithOr(items: readonly string[]): string {
  if (items.length <= 1) {
    return items[0] ?? '';
  }
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

export function sourceColorClass(source?: string | null): string {
  return source ? `color-${source.replace(/[+-]/g, '').toLowerCase()}` : '';
}

export function toPlainSearchText(value: string): string {
  if (!value) {
    return '';
  }
  const transformed = value.includes('@') ? transformLinks(value) : value;
  return transformed.includes('<') ? transformed.replace(/<[^>]+>/g, ' ') : transformed;
}

export function extractEntryText(node: unknown): string {
  if (!node) {
    return '';
  }
  if (typeof node === 'string') {
    return toPlainSearchText(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractEntryText).filter(Boolean).join(' ');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const chunks: string[] = [];
    for (const key of ENTRY_TEXT_KEYS) {
      if (obj[key]) {
        const text = extractEntryText(obj[key]);
        if (text) {
          chunks.push(text);
        }
      }
    }
    return chunks.join(' ');
  }
  return '';
}

export function buildSearchText(parts: string[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function matchesPhrase(searchText: string, query: string): boolean {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return !normalized || searchText.includes(normalized);
}

export function abilityModifier(score: string | number): number {
  return Math.floor((Number(score) - 10) / 2);
}

// 3 -> "+3", 0 -> "+0", -1 -> "-1"
export function formatBonus(bonus: number): string {
  return bonus < 0 ? String(bonus) : `+${bonus}`;
}

// a heading that runs into its text: "Multiattack" -> "Multiattack."
export function formatEntryName(name: string | undefined): string {
  const trimmed = name?.trim() ?? '';
  return !trimmed || /[:.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

// leaves 0 unsigned ("0") for the character builder, unlike formatBonus ("+0")
export function formatAbilityModifier(score: string | number): string {
  const mod = abilityModifier(score);
  return mod > 0 ? `+${mod}` : String(mod);
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 > 3 && mod100 < 21) {
    return `${n}th`;
  }
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
