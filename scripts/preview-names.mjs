#!/usr/bin/env node
// Prints sample names from a name pack in brew/names, for tuning sample lists and ban patterns.
//
// Usage (or npm run preview:names -- <pack-id|all> ...):
//   node scripts/preview-names.mjs <pack-id|all> [--count 30] [--kind full|given|surname] [--gender any|masculine|feminine|neutral]
//                                  [--creativity grounded|balanced|inventive] [--seed 123] [--letters mor --mode start|contain]
//
// Imports the TypeScript engine directly, so it needs a Node with type stripping and module hooks (22.18+).

import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// the app's imports are extensionless and some use the src/ alias, which Node can't follow on its own:
// map src/ to the repo root and try .ts, then /index.ts
const repoRoot = resolve(import.meta.dirname, '..');
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('src/') || (specifier.startsWith('.') && context.parentURL?.endsWith('.ts'))) {
      const base = specifier.startsWith('src/') ? resolve(repoRoot, specifier) : resolve(fileURLToPath(new URL('.', context.parentURL)), specifier);
      const file = [base, `${base}.ts`, resolve(base, 'index.ts')].find(candidate => candidate.endsWith('.ts') && existsSync(candidate));
      if (file) {
        // the repo has no "type": "module", so say so here rather than have Node guess and warn
        return { ...nextResolve(pathToFileURL(file).href, context), format: 'module-typescript' };
      }
    }
    return nextResolve(specifier, context);
  }
});

// imported after the hook is in place
const { compileCulture, generateNames, mulberry32, randomSeed } = await import('src/app/models/name-generator');
const { parseJsonc } = await import('src/app/shared/helpers/jsonc');

const dataRoot = resolve(import.meta.dirname, '../src/assets/data/brew');
const readJson = path => JSON.parse(readFileSync(resolve(dataRoot, path), 'utf8'));

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const target = args[0];
if (!target || target.startsWith('--')) {
  console.log(
    'Usage: node scripts/preview-names.mjs <pack-id|all> [--count 30] [--kind full] [--gender any] [--creativity balanced] [--seed 1] [--letters mor --mode start]'
  );
  process.exit(1);
}

const index = readJson('names/index.json');
const files = new Map(index.map(entry => [entry.id, parseJsonc(readFileSync(resolve(dataRoot, 'names', entry.file), 'utf8'))]));
const memo = new Map();

const seed = Number(option('seed', randomSeed()));
const entries = target === 'all' ? index.filter(entry => !entry.hidden) : index.filter(entry => entry.id === target);
if (!entries.length) {
  console.error(`Unknown pack "${target}"`);
  process.exit(1);
}
for (const entry of entries) {
  const culture = compileCulture(entry.id, files, memo);
  const names = generateNames(culture, {
    count: Number(option('count', 30)),
    kind: option('kind', 'full'),
    gender: option('gender', 'any'),
    creativity: option('creativity', 'balanced'),
    letters: option('letters') ? { letters: option('letters'), mode: option('mode', 'start') } : undefined,
    rng: mulberry32(seed)
  });
  console.log(`\n== ${entry.name} (seed ${seed})`);
  console.log(names.map(name => name.name).join('\n'));
}
