/**
 * Turns one lore post's Markdown into the blocks in src/app/models/lore.ts: HTML chunks and widgets.
 *
 * marked handles all the normal Markdown. This file only adds:
 *   :::kind{attr="value"} … :::      a widget; "== Title | Another" lines split its body into sections
 *   > [!tone] Title                  an Obsidian callout, same as :::callout{tone title}
 *   > [!quote] Name                  same as :::quote{by}
 *   [[Target|label]], {@tag Name}    links
 *   :::sidenote[…]:::, [^1]          notes, printed under the paragraph that refers to them
 *   ==[secret]==                     click-to-reveal text
 *
 * Widget kinds aren't known here. A new one only needs a component and a @case in lore-blocks.component.html.
 * Two attributes mean the same thing on every widget: src is an image to optimize, place is a spot on the map.
 */

import { Marked, Renderer } from 'marked';

const WIDGET_OPEN = /^:::([a-z][\w-]*)(?:\{(.*)\})?\s*$/;
const ROLL_HEADER = /^\d*d\d+$/i;
const ROLL_RANGE = /^\d+(?:\s*[-–—]\s*\d+)?$/;

export function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// readable text of compiled HTML: {@tag}s become their labels, markup and note numbers go
export function plainText(html) {
  return html
    .replace(/\{@[\w-]+\s+([^|}]+)(?:\|([^}]+))?\}/g, (_, name, label) => label || name)
    .replace(/<sup\b.*?<\/sup>/g, '')
    .replace(/<\/(?:p|li|h\d|t[dh]|div|aside|blockquote)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttrs(raw = '') {
  const attrs = {};
  for (const [, key, double, single, bare] of raw.matchAll(/([\w-]+)\s*=\s*(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^\s}]+))/g)) {
    attrs[key] = (double ?? single ?? bare).replace(/\\(["'])/g, '$1');
  }
  return attrs;
}

// the widget at the start of src, split at its own "== Title" lines but not those of widgets nested inside it
function readWidget(src) {
  const lines = src.split('\n');
  const open = WIDGET_OPEN.exec(lines[0]);
  if (!open) {
    return null;
  }
  const body = [];
  const sections = [];
  let target = body;
  let depth = 1;
  let end = 1;
  for (; end < lines.length; end++) {
    const line = lines[end].trimEnd();
    if (WIDGET_OPEN.test(line)) {
      depth++;
    } else if (line === ':::' && --depth === 0) {
      break;
    }
    const title = depth === 1 && /^==\s+(.+)$/.exec(line);
    if (title) {
      target = [];
      sections.push({ titles: title[1].split(/\s+\|\s+/), lines: target });
    } else {
      target.push(line);
    }
  }
  return { raw: lines.slice(0, end + 1).join('\n'), kind: open[1], attrs: parseAttrs(open[2]), body, sections, closed: depth === 0 };
}

// hooks are the parts that need the rest of the site: resolveWikilink(target, label) -> html, resolvePlace(name) -> name,
// processImage(src) -> { src, width?, height? }, onTag(tag, body), slugify(text) and warn(message)
export function createLoreMarkdown(hooks, { alternateFigures = false } = {}) {
  const md = new Marked();
  const footnotes = new Map();
  const headingIds = new Map();
  const toc = [];
  let noteCount = 0;
  let pendingNotes = [];
  let nextSide = 'left';

  const inline = text => md.parseInline(text);

  function addNote(text) {
    const number = ++noteCount;
    pendingNotes.push({ number, html: inline(text.trim()) });
    return `<sup class="lore-sidenote-ref" role="button" tabindex="0" title="Note ${number}" value="${number}">${number}</sup>`;
  }

  // Angular's sanitizer drops id and data-*, so notes pair with their markers by value
  function takeNotes() {
    const notes = pendingNotes.map(note =>
      `<div class="lore-sidenote" value="${note.number}">` +
      `<span class="lore-sidenote-num">${note.number}</span><span>${note.html}</span></div>`
    );
    pendingNotes = [];
    return notes.length ? `<aside class="lore-sidenotes" aria-label="Margin notes">${notes.join('')}</aside>\n` : '';
  }

  const inlineSyntax = (name, marker, pattern, render) => ({
    name,
    level: 'inline',
    start: src => src.indexOf(marker),
    tokenizer(src) {
      const match = pattern.exec(src);
      return match ? { type: name, raw: match[0], match } : undefined;
    },
    renderer: ({ match }) => render(...match)
  });

  md.use({
    extensions: [
      {
        name: 'widget',
        level: 'block',
        childTokens: ['tokens', 'sections'],
        start: src => src.match(/^:::[a-z][\w-]*(?:\{.*\})?\s*$/m)?.index,
        tokenizer(src) {
          const widget = readWidget(src);
          if (!widget) {
            return undefined;
          }
          if (!widget.closed) {
            hooks.warn(`:::${widget.kind} is never closed with :::`);
          }
          const lex = lines => this.lexer.blockTokens(lines.join('\n'), []);
          return {
            type: 'widget',
            raw: widget.raw,
            kind: widget.kind,
            attrs: widget.attrs,
            tokens: lex(widget.body),
            sections: widget.sections.map(({ titles, lines }) => ({ type: 'section', titles, tokens: lex(lines) }))
          };
        },
        // only reached inside a list, quote or table; toBlocks handles widgets everywhere else
        renderer(token) {
          hooks.warn(`:::${token.kind} can't go inside a list, quote or table; showing its text only`);
          return this.parser.parse([token, ...token.sections].flatMap(part => part.tokens));
        }
      },
      {
        name: 'callout',
        level: 'block',
        tokenizer(src) {
          const match = /^ {0,3}> ?\[!([\w-]+)\][+-]?[ \t]*(.*)(?:\n|$)((?: {0,3}>.*(?:\n|$))*)/.exec(src);
          if (!match) {
            return undefined;
          }
          const [raw, name, title, body] = match;
          const tone = name.toLowerCase();
          const isQuote = tone === 'quote';
          return {
            type: 'widget',
            raw,
            kind: isQuote ? 'quote' : 'callout',
            attrs: { ...(isQuote ? {} : { tone }), ...(title && { [isQuote ? 'by' : 'title']: title }) },
            tokens: this.lexer.blockTokens(body.replace(/^ {0,3}> ?/gm, ''), []),
            sections: []
          };
        }
      },
      {
        name: 'footnoteText',
        level: 'block',
        start: src => src.match(/^\[\^[^\]]+\]:/m)?.index,
        tokenizer(src) {
          const match = /^\[\^([^\]]+)\]:[ \t]*(.*(?:\n+(?: {2,}|\t).+)*)/.exec(src);
          if (!match) {
            return undefined;
          }
          footnotes.set(match[1], match[2].replace(/\s*\n\s*/g, ' '));
          return { type: 'footnoteText', raw: match[0] };
        },
        renderer: () => ''
      },
      inlineSyntax('tag', '{@', /^\{@([\w-]+)(?:\s([^}]+))?\}/, (raw, tag, body = '') => {
        hooks.onTag(tag, body);
        return raw;
      }),
      inlineSyntax('wikilink', '[[', /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/, (_, target, label = target) =>
        hooks.resolveWikilink(target.trim(), label.trim())
      ),
      inlineSyntax('sidenote', ':::sidenote[', /^:::sidenote\[([\s\S]*?)\]:::/, (_, text) => addNote(text)),
      inlineSyntax('footnote', '[^', /^\[\^([^\]]+)\]/, (raw, id) =>
        footnotes.has(id) ? addNote(footnotes.get(id)) : escapeHtml(raw)
      ),
      inlineSyntax('redacted', '==[', /^==\[([\s\S]+?)\]==/, (_, secret) =>
        `<span class="lore-redacted-inline" role="button" tabindex="0" title="Click to reveal redacted text">${inline(secret)}</span>`
      )
    ],
    renderer: {
      // like marked's own, but leaves quotes alone so summaries and facts stay searchable
      text(token) {
        return token.tokens ? this.parser.parseInline(token.tokens) : token.escaped ? token.text : escapeHtml(token.text);
      },
      // h1 is the page title
      heading({ depth, tokens }) {
        const level = Math.min(5, Math.max(2, depth));
        return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
      },
      paragraph({ tokens }) {
        return `<p>${this.parser.parseInline(tokens)}</p>\n${takeNotes()}`;
      },
      listitem({ tokens }) {
        return `<li>${this.parser.parse(tokens)}${takeNotes()}</li>\n`;
      },
      // the sanitizer drops <input>
      checkbox: ({ checked }) => (checked ? '☑ ' : '☐ '),
      hr: ({ raw }) => (raw.trim().startsWith('*') ? '<hr class="lore-ornament">\n' : '<hr>\n'),
      image: ({ media, text }) => `<img src="${media.src}" alt="${escapeHtml(text).replace(/"/g, '&quot;')}">`,
      link({ href, tokens }) {
        const label = this.parser.parseInline(tokens);
        if (/^https?:/i.test(href)) {
          return `<a href="${href.replace(/"/g, '%22')}" target="_blank" rel="noopener noreferrer">${label}</a>`;
        }
        return href.startsWith('/') ? `<a class="internal-link" href=".${href}">${label}</a>` : label;
      },
      table(token) {
        const table = Renderer.prototype.table.call(this, token).replace('<table>', '<table class="table table-sm lore-table mb-0">');
        const caption = token.caption ? `<div class="lore-table-bar"><div class="lore-table-caption">${token.caption}</div></div>` : '';
        const scroller = `<div class="table-responsive">${table}</div>`;
        return token.unframed ? scroller : `<div class="lore-table-wrap">${caption}${scroller}</div>\n`;
      },
      // keeps sample {@tag}s in code from turning into links
      code(token) {
        return Renderer.prototype.code.call(this, token).replaceAll('{@', '{&#64;');
      },
      codespan(token) {
        return Renderer.prototype.codespan.call(this, token).replaceAll('{@', '{&#64;');
      }
    }
  });

  // attributes are plain strings unless they contain a link, {@tag}, emphasis or code
  const inlineAttrs = attrs =>
    Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key, /\[\[|\{@|[*`]/.test(value) ? inline(value) : value]));

  function figureAlign(requested) {
    if (requested !== 'alternate' && (requested || !alternateFigures)) {
      return requested;
    }
    const side = nextSide;
    nextSide = side === 'left' ? 'right' : 'left';
    return side;
  }

  function widgetBlock(kind, attrs, tokens, sections = []) {
    const align = kind === 'figure' ? figureAlign(attrs.align) : attrs.align;
    return {
      type: 'widget',
      kind,
      attrs: { ...inlineAttrs(attrs), ...(align ? { align } : {}) },
      body: toBlocks(tokens),
      sections: sections.map(section => ({ titles: section.titles.map(inline), body: toBlocks(section.tokens) }))
    };
  }

  // Every heading starts a new chunk, so its id can go on the element around the chunk
  function toBlocks(tokens, topLevel = false) {
    const blocks = [];
    let chunk = [];

    const flush = () => {
      const html = (md.parser(chunk) + takeNotes()).trim();
      const [heading] = chunk;
      chunk = [];
      if (!html) {
        return;
      }
      if (heading.type !== 'heading') {
        blocks.push({ type: 'html', html });
        return;
      }
      const text = plainText(/^<h\d>(.*?)<\/h\d>/s.exec(html)[1]);
      const id = uniqueId(text);
      blocks.push({ type: 'html', id, html });
      if (topLevel && heading.depth <= 4) {
        toc.push({ id, level: Math.max(2, heading.depth), text });
      }
    };

    for (const token of tokens) {
      const image = token.type === 'paragraph' && token.tokens.length === 1 && token.tokens[0].type === 'image' ? token.tokens[0] : null;
      if (token.type === 'heading') {
        flush();
        chunk.push(token);
      } else if (token.type === 'widget') {
        flush();
        blocks.push(widgetBlock(token.kind, token.attrs, token.tokens, token.sections));
      } else if (image) {
        flush();
        blocks.push(widgetBlock('figure', { ...image.media, alt: image.text }, image.title ? md.lexer(image.title) : []));
      } else if (token.type === 'table') {
        // a ##### heading right above a table is its caption
        const caption = chunk.at(-1)?.depth === 5 ? inline(chunk.pop().text) : '';
        const die = token.header[0].text.trim();
        if (ROLL_HEADER.test(die) && token.rows.every(([first]) => ROLL_RANGE.test(first.text.trim()))) {
          flush();
          blocks.push({
            type: 'widget',
            kind: 'roll-table',
            attrs: { die: die.replace(/^d/i, '1d'), ...(caption ? { caption } : {}) },
            body: [{ type: 'html', html: md.parser([{ ...token, unframed: true }]) }],
            sections: []
          });
        } else {
          chunk.push({ ...token, caption });
        }
      } else {
        chunk.push(token);
      }
    }
    flush();
    return blocks;
  }

  function uniqueId(text) {
    const base = hooks.slugify(text) || 'section';
    const count = (headingIds.get(base) ?? 0) + 1;
    headingIds.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  }

  async function compile(source, title) {
    const tokens = md.lexer(source);
    if (tokens[0]?.type === 'heading' && tokens[0].depth === 1 && tokens[0].text.toLowerCase() === title.toLowerCase()) {
      tokens.shift();
    }
    await Promise.all(md.walkTokens(tokens, async token => {
      if (token.type === 'image') {
        token.media = await hooks.processImage(token.href);
      } else if (token.type === 'widget') {
        const { src, place } = token.attrs;
        Object.assign(token.attrs, src ? await hooks.processImage(src) : {}, place ? { place: hooks.resolvePlace(place) } : {});
      }
    }));
    return { blocks: toBlocks(tokens, true), toc };
  }

  return { compile, inline };
}
