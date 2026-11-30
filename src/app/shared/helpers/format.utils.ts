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
  'will',
  'daily',
  'spells',
  'once',
  'twice',
  'thrice',
  'cantrip',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth'
] as const;

// like Angular's TitleCasePipe, but keeps apostrophes inside a word ("artisan's" -> "Artisan's")
export function titleCase(value: string | null | undefined): string {
  return (value ?? '').replace(/[\p{L}\p{N}']+/gu, word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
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

export function formatAbilityModifier(score: string | number): string {
  const mod = Math.floor((Number(score) - 10) / 2);
  return mod > 0 ? `+${mod}` : String(mod);
}
