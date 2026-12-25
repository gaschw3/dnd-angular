export type LoreCategory = 'deity' | 'recap' | 'essay' | 'in-world';
export type LoreFormat = 'article' | 'treatise' | 'broadsheet' | 'chronicle' | 'shrine' | 'koan';
export type LoreMotif = 'arkhos' | 'royal' | 'pfennig' | 'astral' | 'wordless';

export const LORE_CATEGORY_LABELS: Readonly<Record<LoreCategory, string>> = {
  deity: 'Deities',
  recap: 'Session Recaps',
  essay: 'Lore & History',
  'in-world': 'In-World Writings'
};

export const LORE_CATEGORY_SINGULAR: Readonly<Record<LoreCategory, string>> = {
  deity: 'Deity',
  recap: 'Session Recap',
  essay: 'Lore Essay',
  'in-world': 'In-World Document'
};

export interface LoreHero {
  src: string;
  alt: string;
  caption?: string;
  position?: string;
  width?: string;
  height?: string;
}

export interface LorePlaceRef {
  id: string;
  name: string;
}

export interface LoreBacklink {
  id: string;
  title: string;
  category: LoreCategory;
  draft?: boolean;
}

export interface LoreNavLink {
  id: string;
  title: string;
  draft?: boolean;
}

export interface LoreTocItem {
  id: string;
  level: number;
  text: string;
}

export interface LoreNote {
  number: number;
  html: string;
}

// compiled Markdown, still holding {@tag}s for RichTextPipe; id is the heading it starts with, if any
export interface LoreHtml {
  type: 'html';
  id?: string;
  html: string;
}

// one "== Title | Another title" part of a widget; titles are HTML too
export interface LoreSection {
  titles: string[];
  body: LoreBlock[];
}

// a :::kind{attrs} block; each kind has its own component in pages/lore/widgets
export interface LoreWidget {
  type: 'widget';
  kind: string;
  attrs: Record<string, string>;
  body: LoreBlock[];
  sections: LoreSection[];
}

export type LoreBlock = LoreHtml | LoreWidget;

export interface LoreSummary {
  id: string;
  title: string;
  subtitle?: string;
  category: LoreCategory;
  format: LoreFormat;
  motif?: LoreMotif;
  summary?: string;
  excerpt: string;
  date?: string;
  inWorldDate?: string;
  author?: string;
  campaign?: string;
  session?: number;
  featured?: boolean;
  draft?: boolean;
  tags: string[];
  aliases?: string[]; // other names global search finds it by
  hero?: LoreHero;
  facts?: Record<string, string>;
  readingMinutes: number;
  wordCount: number;
  mentionedPlaces: LorePlaceRef[];
  mentionedLore: string[];
  backlinks: LoreBacklink[];
}

export interface LoreArticle extends LoreSummary {
  toc: LoreTocItem[];
  blocks: LoreBlock[];
  notes?: LoreNote[];
  prev?: LoreNavLink;
  next?: LoreNavLink;
}

export function loreSubtitle(entry: LoreSummary): string {
  const parts: string[] = [];
  if (entry.draft) {
    parts.push('Draft');
  }
  if (entry.category === 'recap' && entry.campaign) {
    parts.push(entry.session !== undefined ? `${entry.campaign} · Session ${entry.session}` : entry.campaign);
  } else {
    parts.push(LORE_CATEGORY_SINGULAR[entry.category]);
  }
  if (entry.subtitle) {
    parts.push(entry.subtitle);
  } else if (entry.inWorldDate) {
    parts.push(entry.inWorldDate);
  }
  return parts.join(' · ');
}

export interface LorePublishedDate {
  label: string;
  full: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const FULL_DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const MS_PER_DAY = 86_400_000;

// Recent posts (< 30 days) show relative "Posted: ... ago"; older or future posts show the formatted publish date.
export function formatLoreDate(date?: string, now: Date = new Date()): LorePublishedDate | null {
  const trimmed = date?.trim();
  if (!trimmed) {
    return null;
  }

  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) {
    return { label: trimmed, full: trimmed };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localDate = new Date(year, month - 1, day);
  if (localDate.getFullYear() !== year || localDate.getMonth() !== month - 1 || localDate.getDate() !== day) {
    return { label: trimmed, full: trimmed };
  }

  const full = FULL_DATE_FMT.format(localDate);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dateUtc = Date.UTC(year, month - 1, day);
  const diffDays = Math.round((todayUtc - dateUtc) / MS_PER_DAY);

  if (diffDays === 0) {
    return { label: 'Posted today', full };
  }
  if (diffDays === 1) {
    return { label: 'Posted: 1 day ago', full };
  }
  if (diffDays > 1 && diffDays < 7) {
    return { label: `Posted: ${diffDays} days ago`, full };
  }
  if (diffDays >= 7 && diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return { label: `Posted: ${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`, full };
  }
  return { label: SHORT_DATE_FMT.format(localDate), full };
}
