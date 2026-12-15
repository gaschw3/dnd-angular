#!/usr/bin/env node
/**
 * npm start: runs ng serve next to the lore watcher, so saving a post in src/content/lore/ reloads the page.
 * Arguments go to ng serve, e.g. npm start -- --port 4300
 */

import { spawn } from 'node:child_process';

const run = (args, stdin) => spawn(process.execPath, args, { stdio: [stdin, 'inherit', 'inherit'] });

const lore = run(['scripts/build-lore.mjs', '--watch'], 'ignore');
const serve = run(['node_modules/@angular/cli/bin/ng.js', 'serve', ...process.argv.slice(2)], 'inherit');

serve.on('exit', code => {
  lore.kill();
  process.exitCode = code ?? 0;
});
