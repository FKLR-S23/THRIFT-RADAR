'use strict';

/**
 * Loads every *.test.js file in this folder into one process; node:test
 * reports results and sets a non-zero exit code if anything fails.
 */
const fs = require('node:fs');
const path = require('node:path');

for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith('.test.js')).sort()) {
  require(path.join(__dirname, f));
}
