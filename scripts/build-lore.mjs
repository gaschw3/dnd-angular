#!/usr/bin/env node
/**
 * Compiles the Markdown posts in src/content/lore/ into what the site loads:
 *   - src/assets/data/brew/lore/index.json    every post's summary, metadata and backlinks
 *   - src/assets/data/brew/lore/<slug>.json   the full post (see src/app/models/lore.ts)
 *   - src/assets/lore/<slug>/*                its images, as .webp (or the original .svg)
 *
 * All of that is git-ignored. npm start, build, test and deploy run this script first.
 *
 * Usage:
 *   node scripts/build-lore.mjs [--drafts] [--watch]
 *     --drafts   include posts marked draft: true
 *     --watch    include drafts, and rebuild whenever something in src/content/lore/ changes
 *
 * A post is <slug>.md, or <slug>/<slug>.md with its images beside it. Names starting with _ or . are skipped.
 * The Markdown itself is handled in lib/lore-markdown.mjs; widget-sampler.md shows everything a post can use.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { parse as parseYaml } from 'yaml';

import { createLoreMarkdown, escapeHtml, plainText } from './lib/lore-markdown.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const CONTENT_DIR = path.join(ROOT_DIR, 'src/content/lore');
const OUT_DATA_DIR = path.join(ROOT_DIR, 'src/assets/data/brew/lore');
const OUT_MEDIA_DIR = path.join(ROOT_DIR, 'src/assets/lore');
const MAP_LOCATIONS_PATH = path.join(ROOT_DIR, 'src/assets/data/brew/mapLocations.json');

const WATCH = process.argv.includes('--watch');
const DRAFTS = WATCH || process.argv.includes('--drafts');

const CATEGORIES = new Set(['deity', 'recap', 'essay', 'in-world']);
const MAX_IMAGE_WIDTH = 1600;
const IMAGE_QUALITY = 84;
const WORDS_PER_MINUTE = 220;

// Matches src/app/shared/helpers/text.ts so generated slugs and {@tag} routes always agree.
function slugify(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// place names by slug, for [[wikilinks]] and place="…"
function loadMapPlaces() {
  const places = new Map();
  const regions = JSON.parse(fs.readFileSync(MAP_LOCATIONS_PATH, 'utf8'));
  for (const [key, region] of Object.entries(regions)) {
    if (key.startsWith('$')) {
      continue;
    }
    for (const entry of ['labels', 'cities', 'towns', 'places', 'hidden'].flatMap(bucket => region[bucket] ?? [])) {
      const name = String((Array.isArray(entry) ? entry[0] : entry.name) ?? '').replace(/\n/g, ' ').trim();
      if (name) {
        places.set(slugify(name), name);
      }
    }
  }
  return places;
}

function readPosts() {
  return fs.readdirSync(CONTENT_DIR, { withFileTypes: true })
    .filter(entry => !/^[._]/.test(entry.name))
    .map(entry => entry.isDirectory()
      ? { slug: slugify(entry.name), file: path.join(CONTENT_DIR, entry.name, `${entry.name}.md`) }
      : { slug: slugify(path.parse(entry.name).name), file: path.join(CONTENT_DIR, entry.name) })
    .filter(({ file }) => file.endsWith('.md') && postExists(file))
    .map(readPost)
    .filter(post => DRAFTS || !post.meta.draft)
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

// a folder's post has to share its name, which is easy to miss when renaming one
function postExists(file) {
  const exists = fs.existsSync(file);
  if (!exists) {
    console.warn(`[lore] skipped a folder with no post in it: expected ${path.relative(ROOT_DIR, file)}`);
  }
  return exists;
}

function readPost({ slug, file }) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const [, frontmatter = '', body] = /^(?:---\n([\s\S]*?)\n---(?:\n|$))?([\s\S]*)$/.exec(text);
  try {
    const meta = parseYaml(frontmatter) ?? {};
    return { slug, file, meta, title: String(meta.title ?? slug), body: body.trimStart() };
  } catch (error) {
    throw new Error(`${path.relative(ROOT_DIR, file)} frontmatter: ${error.message}`, { cause: error });
  }
}

// unchanged files are left alone so ng serve only reloads for real edits
function writeIfChanged(file, content) {
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(content))) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

async function processImage(src, post, outputs, warn) {
  if (/^(?:https?:\/\/|(?:\.\/)?assets\/)/i.test(src)) {
    return { src: src.replace(/^\.\//, '') };
  }
  const source = path.resolve(path.dirname(post.file), src);
  if (!fs.existsSync(source)) {
    warn(`image not found: ${src}`);
    return { src };
  }

  const { name, ext } = path.parse(source);
  const isSvg = ext.toLowerCase() === '.svg';
  const fileName = `${slugify(name) || 'image'}${isSvg ? '.svg' : '.webp'}`;
  const output = path.join(OUT_MEDIA_DIR, post.slug, fileName);
  outputs.add(output);

  if (isSvg) {
    writeIfChanged(output, fs.readFileSync(source));
  } else if (!fs.existsSync(output) || fs.statSync(output).mtimeMs < fs.statSync(source).mtimeMs) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    await sharp(source).rotate().resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true }).webp({ quality: IMAGE_QUALITY }).toFile(output);
  }
  const { width, height } = await sharp(output).metadata();
  return { src: `assets/lore/${post.slug}/${fileName}`, width: String(width), height: String(height) };
}

async function compilePost(post, { postsByName, mapPlaces, outputs }) {
  const { meta, slug, title } = post;
  const places = new Map();
  const links = new Set();
  const unwritten = new Set();
  const warn = message => console.warn(`[lore] ${slug}: ${message}`);
  const image = src => processImage(src, post, outputs, warn);

  // the map's own spelling of a place, noted as mentioned in this post
  const resolvePlace = name => {
    const id = slugify(name);
    const known = mapPlaces.get(id);
    if (known) {
      places.set(id, known);
    }
    return known ?? name;
  };

  const linkPost = id => {
    if (id && id !== slug) {
      links.add(id);
    }
  };

  const markdown = createLoreMarkdown({
    slugify,
    warn,
    processImage: image,
    resolvePlace,
    onTag(tag, body) {
      const target = body.split(/[|?]/)[0].trim();
      if (tag === 'place') {
        resolvePlace(target);
      } else if (tag === 'lore') {
        linkPost(slugify(target));
      }
    },
    // another post, then a place on the map, then plain text until that entry is written
    resolveWikilink(target, label) {
      const id = slugify(target);
      const linked = postsByName.get(id);
      if (linked) {
        linkPost(linked.slug);
        return `{@lore ${linked.slug}|${label}}`;
      }
      if (mapPlaces.has(id)) {
        const name = resolvePlace(target);
        return name === label ? `{@place ${name}}` : `{@place ${name}|${label}}`;
      }
      unwritten.add(target);
      return `<span class="lore-unwritten" title="Entry not yet written">${escapeHtml(label)}</span>`;
    }
  }, { alternateFigures: meta.autoAlternateFigures });

  if (meta.category && !CATEGORIES.has(meta.category)) {
    warn(`unknown category "${meta.category}", using essay`);
  }

  const { blocks, toc } = await markdown.compile(post.body, title);
  const inline = value => (value ? markdown.inline(String(value)) : undefined);
  const text = value => (value === undefined || value === null ? undefined : String(value));
  const facts = Object.entries(meta.facts ?? {}).map(([name, value]) => [name, markdown.inline(String(value))]);
  const summary = inline(meta.summary);
  const hero = meta.hero && {
    ...(await image(meta.hero)),
    alt: text(meta.heroAlt) ?? title,
    caption: inline(meta.heroCaption),
    position: text(meta.heroPosition)
  };
  const wordCount = blockText(blocks).split(/\s+/).filter(Boolean).length;

  // in watch mode this would repeat on every save
  if (unwritten.size && !WATCH) {
    console.log(`[lore] ${slug}: no entry yet for ${[...unwritten].sort().join('; ')}`);
  }

  // undefined fields are left out of the JSON
  return {
    id: slug,
    title,
    subtitle: text(meta.subtitle),
    category: CATEGORIES.has(meta.category) ? meta.category : 'essay',
    format: meta.format ?? 'article',
    motif: meta.motif,
    summary,
    excerpt: summary ? plainText(summary) : excerptOf(blocks),
    date: text(meta.date),
    inWorldDate: text(meta.inWorldDate),
    author: text(meta.author),
    campaign: text(meta.campaign),
    session: meta.session,
    featured: meta.featured || undefined,
    tags: [meta.tags ?? []].flat().map(String),
    aliases: meta.aliases && [meta.aliases].flat().map(String),
    hero: hero || undefined,
    facts: facts.length ? Object.fromEntries(facts) : undefined,
    readingMinutes: Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE)),
    wordCount,
    mentionedPlaces: [...places].map(([id, name]) => ({ id, name })),
    mentionedLore: [...links],
    backlinks: [],
    toc,
    blocks
  };
}

function blockText(blocks) {
  return blocks
    .map(block => block.type === 'html'
      ? plainText(block.html)
      : [blockText(block.body), ...block.sections.flatMap(({ titles, body }) => [...titles.map(plainText), blockText(body)])].join(' '))
    .join(' ');
}

function excerptOf(blocks) {
  const paragraph = blocks.map(block => /<p>(.*?)<\/p>/s.exec(block.html ?? '')?.[1]).find(Boolean) ?? '';
  const text = plainText(paragraph);
  return text.length > 180 ? `${text.slice(0, 177).trimEnd()}…` : text;
}

function linkPosts(articles) {
  const byId = new Map(articles.map(article => [article.id, article]));
  for (const { id, title, category, mentionedLore } of articles) {
    for (const target of mentionedLore) {
      byId.get(target)?.backlinks.push({ id, title, category });
    }
  }

  // previous and next session within each campaign
  const recaps = articles.filter(article => article.category === 'recap' && typeof article.session === 'number');
  const campaigns = Map.groupBy(recaps, article => (article.campaign ?? '').toLowerCase());
  for (const sessions of campaigns.values()) {
    sessions.sort((a, b) => a.session - b.session);
    sessions.forEach((article, i) => {
      const [prev, next] = [sessions[i - 1], sessions[i + 1]];
      article.prev = prev && { id: prev.id, title: prev.title };
      article.next = next && { id: next.id, title: next.title };
    });
  }
}

// featured first, then newest, then by title; undated posts go last
function byListOrder(a, b) {
  return Number(b.featured ?? false) - Number(a.featured ?? false)
    || (b.date ?? '').localeCompare(a.date ?? '')
    || a.title.localeCompare(b.title);
}

function removeStale(outputs) {
  for (const dir of [OUT_DATA_DIR, OUT_MEDIA_DIR].filter(dir => fs.existsSync(dir))) {
    for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      const file = path.join(entry.parentPath, entry.name);
      if (entry.isFile() && !outputs.has(file)) {
        fs.unlinkSync(file);
      }
    }
  }
}

async function build() {
  const posts = readPosts();
  const postsByName = new Map(posts.flatMap(post =>
    [post.slug, post.title, post.meta.aliases ?? []].flat().map(name => [slugify(name), post])
  ));
  const outputs = new Set();
  const context = { postsByName, mapPlaces: loadMapPlaces(), outputs };

  const articles = [];
  for (const post of posts) {
    articles.push(await compilePost(post, context));
  }
  linkPosts(articles);

  const writeJson = (name, data) => {
    const file = path.join(OUT_DATA_DIR, `${name}.json`);
    outputs.add(file);
    writeIfChanged(file, JSON.stringify(data, null, 2) + '\n');
  };
  for (const article of articles) {
    writeJson(article.id, article);
  }
  writeJson('index', articles.sort(byListOrder).map(({ blocks, toc, prev, next, ...summary }) => summary));
  removeStale(outputs);
  console.log(`[lore] Built ${articles.length} posts`);
}

if (WATCH) {
  // a half-typed post shouldn't stop the watcher; its last good version stays up
  const rebuild = () => build().catch(error => console.error(`[lore] ${error.message}`));
  let building = rebuild();
  let timer;
  fs.watch(CONTENT_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => (building = building.then(rebuild)), 100);
  });
} else {
  await build();
}
