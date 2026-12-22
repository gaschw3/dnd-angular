---
title: Widget Sampler
subtitle: Everything a lore post can do
category: essay
# drafts show up under npm start but are left out of builds and deploys
draft: true
# one of article, treatise, broadsheet, chronicle, shrine
format: article
# optional: arkhos, royal, pfennig, astral
motif: astral
date: 2026-12-10
inWorldDate: The Ides of Testing
author: The Archivist
summary: One of each widget, next to the Markdown that makes it. Copy whatever looks fun into a real post.
hero: ./deities/arkhos/eos-god-of-the-sun/eos-sun-plate.svg
heroCaption: "`hero`, `heroAlt`, `heroCaption` and `heroPosition` set this picture."
heroPosition: center 40%
tags:
  - Reference
facts:
  Facts: Any name and value, links included
  Example Place: "[[Olynthos]]"
  Example Spell: "{@spell Fireball}"
---

This is a normal post with `draft: true` at the top, so you'll only see it locally. Regular Markdown works as usual: **bold**, *italic*, ~~struck~~, `code` and [links](https://daringfireball.net/projects/markdown/).

## Formats

`format` changes the header and the opening of a post:

- [[Treatise Format|treatise]]: a drop cap
- [[Broadsheet Format|broadsheet]]: a centered header between double rules, with the title in capitals
- [[Shrine Format|shrine]]: a centered header and a drop cap
- `article` and `chronicle`: the plain look of this page

## Links and Inline Extras

| Write | Get |
|---|---|
| `[[Olynthos]]` | [[Olynthos]], a map place |
| `[[S2\|that tree business]]` | [[S2\|that tree business]], another post by title or alias |
| `[[The Unwritten Book]]` | [[The Unwritten Book]], which turns into a link once the post exists |
| `{@creature zombie\|zombies}` | {@creature zombie\|zombies}, or any other tag the site knows |
| `{@dice 2d6}` | {@dice 2d6}, rollable |
| `==[secret]==` | The culprit was ==[the **butler**]==, click to reveal |

Inside a table, write the `|` in a link as `\|`, same as in Obsidian.

Notes can be written in place:::sidenote[Like this one, with a link to [[Mornrise]].]::: or as a footnote.[^1] Either way they appear in the side margin alongside the text, with click-to-jump links.

[^1]: Written as `[^1]` in the text and `[^1]: ...` anywhere else in the post.

```md
Notes can be written in place:::sidenote[Like this one.]::: or as a footnote.[^1]

[^1]: The footnote's text.
```

## Plain Blocks

1. Numbered lists
2. With nested ones
   - as deep
     - as you like
3. And task lists
   - [x] done
   - [ ] not done

> A plain blockquote. Use `:::quote` or `> [!quote]` for spoken lines and excerpts.

##### A five-# heading right above a table is its caption
| Left | Centered | Right |
|---|:---:|---:|
| Torch | 1 | 1 cp |
| Lantern, Bullseye | 2 | 10 gp |

A `---` line is a plain rule:

---

and `***` is an ornament:

***

## Roll Tables

A table is rollable when its first header is a die and its first column is rolls. No widget needed.

##### What's in the Satchel?
| 2d6 | Contents |
|:---:|---|
| 2 | A {@item Bag of Holding}, somehow smaller than the satchel |
| 3-5 | Crumbs |
| 6-8 | Someone else's mail |
| 9-11 | 2d10 silver pieces |
| 12 | A very calm toad |

## Figures

:::figure{src="./blog/sting.png" alt="A softly glowing mythril sword." credit="[Nino Is](https://www.instagram.com/is.nino/)" align="right" frame="plate"}
`align="right" frame="plate"`
:::

```md
:::figure{src="./tower.png" alt="A tower" credit='"Original Title" by [Artist](https://example.com)' align="right" frame="plate"}
The caption.
:::
```

`credit` adds an optional second attribution line (supports Markdown links and `{@tag}`s; wrap in single quotes if the title has double quotes). `align` is left, right, center, wide, full, or alternate, which switches sides each time. `frame` is bevel, plate, parchment, engraving or clean. Text wraps around left and right figures until the next heading.

A Markdown image on its own line is a figure too:

![A tower with a dead tree growing out of it](./blog/sting.png "`![alt](tower.png \"the caption\")`")

## Quotes

```md
:::quote{by="Marishka" source="Fleeting Fox Caravan"}
"Once it is known, the future can be a heavy burden."
:::
```

:::quote{by="Marishka" source="Fleeting Fox Caravan"}
"Once it is known, the future can be a heavy burden."
:::

Or the callout way, with the name on the first line:

```md
> [!quote] Marishka
> "You're standing on my foot."
```

> [!quote] Marishka
> "You're standing on my foot."

## Letters

Seals are red, orange, gold, green, blue, purple, black or white, and red if you leave `seal` out. Leave out `sealed` and the letter starts open.

```md
:::letter{from="Gustav" to="[[S2|Siegfried]]" date="First frost" seal="blue" sealed=true signature="— G."}
Burn this after reading.
:::
```

:::letter{from="Gustav" to="[[S2|Siegfried]]" date="First frost" seal="blue" sealed=true signature="— G."}
Burn this after reading.
:::

:::letter{to="Whom it may concern" seal="gold"}
This one was never sealed.
:::

## Map Insets

With nothing inside, an inset shows the place's gazetteer summary.

```md
:::map-inset{place="Fairpoint"}
:::
```

:::map-inset{place="Fairpoint"}
:::

:::map-inset{place="Mornrise"}
Or write your own description of [[Mornrise]].
:::

## Callouts

```md
> [!warning] Here be spoilers
> Obsidian's callout syntax.
```

> [!warning] Here be spoilers
> Obsidian's callout syntax.

> [!secret]
> The secret tone, without a title.

> [!myth] The [[Arkhos|Arkhosan]] Version
> For legends and tall tales. Titles can have links too.

:::callout{tone="lore" title="The long way"}
The same thing written as a widget. Any other tone looks like this one.
:::

## Spoilers and Censored Records

```md
:::spoiler{label="Who did it?"}
The butler.
:::

:::censor{by="The Inquisition" reason="Sealed until the trial ends."}
The butler, but *officially*.
:::
```

:::spoiler{label="Who did it?"}
The butler.
:::

:::censor{by="The Inquisition" reason="Sealed until the trial ends."}
The butler, but *officially*.
:::

## Tabs

`== Title` lines split a widget into sections. Here each one is a tab, and widgets can go inside widgets.

```md
:::tabs
== The Temple
The sun rises because Eos wills it.

== The Docks
:::quote{by="A fishmonger"}
"It's up, innit?"
:::
:::
```

:::tabs
== The Temple
The sun rises because Eos wills it.

== The Docks
:::quote{by="A fishmonger"}
"It's up, innit?"
:::
:::

## Piety

Sections that start with a number are blessings. The two before them are what earns piety and what loses it.

```md
:::piety
== Earning Piety
- Return a lost book

== Losing Piety
- Dog-ear a page

== 3+ | Shelver | Optional subtitle
You always know which way is north in a library.

== 10+ | Librarian
You can cast {@spell silence} once per long rest.
:::
```

:::piety
== Earning Piety
- Return a lost book

== Losing Piety
- Dog-ear a page

== 3+ | Shelver | Optional subtitle
You always know which way is north in a library.

== 10+ | Librarian
You can cast {@spell silence} once per long rest.
:::

## Making a New Widget

1. Copy a small one from `src/app/pages/lore/widgets/`, such as `spoiler.component.ts` and its `.scss`.
2. Add it to the imports and the `@switch` in `lore-blocks.component`.
3. Write `:::your-widget` in a post.

The compiler doesn't need to know about it. Your component gets the attributes as `widget().attrs`, the text inside as `widget().body`, and any `== Title | Another title` parts as `widget().sections`.
