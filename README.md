## D&D Angular App
More or less a test/personal site that I use to play/run D&D 5e except this time made with Angular and a view towards using components and JSON as if things were coming from an API instead of just local files. It is mostly up to date with current play material but small changes/additions/subtractions have been made throughout based mostly on my whims.

## To-Do
* Move the remaining data onto convert scripts: the `src/assets/data` year folders show what's done (`2026/` is converted; `2024/` items and ancestries aren't yet. `2024/spells` is kind of mostly converted, but also has so much BREW and changes that I'm not going to bother actually redoing it)
* Nice but unlikely would be some kind of Markdown -> JSON converter to type up homebrew

## Running Locally
Ostensibly you could run this locally if you have npm and node installed. Just pull from this repo and then in the same directory as package.json run:

`npm ci`

`npm start`

Pages should be served up at `http://localhost:4200/`

## Writing Lore Posts
Every Markdown file in `src/content/lore/` is a post, whatever it's called, in folders of any depth. Its file name is its address, so `recaps/pfennig/S2, the Tree.md` is `/lore/s2-the-tree`. If another post already has that address, the folder goes in front: `/lore/pfennig-s2-the-tree`. 

`npm start` compiles them and reloads the page whenever one is saved. The compiled JSON and images are git-ignored, and `npm run build`, `npm test` and `npm run deploy` recompile them first as well.

`src/content/lore/widget-sampler.md` uses every widget and setting, and shows how to add a new widget. Read it at `/lore/widget-sampler` while `npm start` is running. It has `draft: true`, so it stays out of builds and deploys.

## Making Monsters
The Monster Creator (`/monster-creator`) fills in a stat block from a role, a style, a CR and a rank. Everything it starts from is in `src/app/models/monster-creator/`:

- `baseline.ts`: the usual numbers for each CR
- `roles.ts`: the roles and their styles, with their changes to those numbers and their attacks
- `signatures.ts`: the abilities that styles start with
- `ranks.ts`: how minions, elites and bosses differ from normal monsters
- `legendary.ts`: the legendary actions bosses start with
- `kinds.ts`: what each creature type and kind (goblin, zombie) usually has, with their abilities in `traits.ts`
- `shapes.ts`: how animals and monsters are built (wolf, spider), for any creature type
- `spell-lists.ts`: the arcane, divine and primal spells each style picks from, with the best picks first
- `spell-themes.ts`: which spells suit fire, death and so on
- `odd-features.ts`: what the Odd Feature menu adds

To get a monster out of it:

- **Copy Text** gives a plain stat block, which Foundry's 5e Statblock Importer can also read.
- **Copy JSON** gives an entry for `src/assets/data/2026/bestiary/brew.json`. Paste it into the list there to add the monster to the Bestiary and Encounter Builder.

**Tweak in Monster Creator**, on any monster in the Bestiary, starts from a copy of it. The copy keeps how it differs from the usual numbers for its CR (`clone.ts`), so it matches the original until its CR, role, style or rank changes, and then scales from there.

Abilities can be borrowed from any monster in the bestiary. `npm start` also adds the ones from Conflux Creatures, which `scripts/convert-conflux.mjs` pulls out of `foundry-homebrew/`. Those stay out of builds and deploys.

## Data Link Checking
`src/app/shared/link-integrity.spec.ts` runs as part of `npm test`. It checks that every `{@tag ...}` in the JSON (e.g. `{@spell Fireball}`) points to another entry with a matching id.

There is a collection of known broken links:
- old spells that haven't migrated to the new spells JSON
- generic magic items with no entry in the items JSON (e.g. '+1 Longsword')

They're listed in `src/app/shared/known-broken-links.json` so they don't fail the tests. The test fails when:
- a JSON tag points to a nonexistent page (e.g. typo'd page names, bad rename, removal of a previously used entry from sibling JSONs)
- a JSON tag is unrecognized (e.g. typo `{@spel ..}` or new tag `{@diety ..}`)
- an entry in the broken list is fixed

You can regen the broken-links list to accept a new state:

`$env:UPDATE_KNOWN_LINKS=1; npm test -- --watch=false; Remove-Item Env:UPDATE_KNOWN_LINKS` (PowerShell)

New tags that should just show text need to be added to 'TEXT_ONLY_TAGS' in link-integrity spec.

## Deploying to gh-pages
Just because I'll probably forget:

`npm install -g angular-cli-ghpages` (don't need this one anymore, but maybe on a different machine)

`npm run deploy` runs lint and the tests, then rebuilds map images (`npm run build:map`), then runs `ng deploy --base-href="https://gaschw3.github.io/dnd-angular/"` (base-href is required like this, it doesn't work per the cli-githubpage docs otherwise)

If you're on Windows, don't run `ng deploy`, it fails because there are so many map tiles. The npm script runs `scripts/batch-git-rm.cjs` to get around it.

The map images are git-ignored and built from the source art listed in `scripts/map-sources.json`, so deploy from a machine that has that art.

Should update within a few minutes to most recent version.

## Service Worker
Production builds include a service worker (`ngsw-config.json`) that saves the compendium on first visit (map tiles are only saved once they've been viewed)

- After a deploy, you'll see the old version once more while the new one downloads, then get it on next page load.
- Doesn't affect local servers
