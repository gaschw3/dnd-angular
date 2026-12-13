export type LoreCategory = 'deity' | 'recap' | 'essay' | 'in-world';
export type LoreFormat = 'article' | 'treatise' | 'broadsheet' | 'chronicle' | 'shrine';
export type LoreMotif = 'arkhos' | 'royal' | 'pfennig' | 'astral';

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
}

export interface LoreNavLink {
  id: string;
  title: string;
}

export interface LoreTocItem {
  id: string;
  level: number;
  text: string;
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

// a :::kind{attrs} block; each kind has its own component in controllers/lore/widgets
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
  tags: string[];
  aliases?: string[];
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
  prev?: LoreNavLink;
  next?: LoreNavLink;
}

export function loreSubtitle(entry: LoreSummary): string {
  const parts: string[] = [];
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
