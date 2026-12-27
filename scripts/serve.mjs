#!/usr/bin/env node
/**
 * npm start: runs ng serve next to the lore watcher, so saving a post in src/content/lore/ reloads the page.
 * Also prepares the Conflux Creatures abilities for the Monster Creator, which only local runs have.
 * Arguments go to ng serve, e.g. npm start -- --port 4300
 */

import { spawn } from 'node:child_process';
import { convertConflux } from './convert-conflux.mjs';

const run = (args, stdin) => spawn(process.execPath, args, { stdio: [stdin, 'inherit', 'inherit'] });

convertConflux({ onlyIfStale: true });

const lore = run(['scripts/build-lore.mjs', '--watch'], 'ignore');
const serve = run(['node_modules/@angular/cli/bin/ng.js', 'serve', ...process.argv.slice(2)], 'inherit');

serve.on('exit', code => {
  lore.kill();
  process.exitCode = code ?? 0;
});
