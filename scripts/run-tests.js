#!/usr/bin/env node
'use strict';

/**
 * Cross-platform test runner (works the same in PowerShell, cmd and bash).
 *
 *   npm test            unit + integration tests of src/core, run inside
 *                       Electron's own Node.js (ELECTRON_RUN_AS_NODE) so they
 *                       use exactly the runtime and SQLite binary the app uses
 *   npm run test:e2e    launches the real desktop app (hidden test data folder)
 *                       and drives it with Playwright
 *   npm run test:all    both
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const mode = process.argv[2] || 'unit';

function run(cmd, args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  // Some environments inject Node-only flags that Electron rejects.
  delete env.NODE_OPTIONS;
  const res = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env });
  if (res.error) {
    console.error(res.error.message);
    return 1;
  }
  return res.status ?? 1;
}

let electronPath;
try {
  electronPath = require('electron');
} catch {
  console.error('Electron is not installed. Run "npm install" first.');
  process.exit(1);
}

let code = 0;
if (mode === 'unit' || mode === 'all') {
  console.log('\n=== Unit & integration tests (Electron Node runtime) ===\n');
  code = run(electronPath, [path.join('tests', 'unit', 'index.js')], { ELECTRON_RUN_AS_NODE: '1' }) || code;
}
if (mode === 'e2e' || mode === 'all') {
  console.log('\n=== End-to-end smoke test (real app window) ===\n');
  code = run(process.execPath, [path.join('tests', 'e2e', 'smoke.js')]) || code;
}
process.exit(code);
