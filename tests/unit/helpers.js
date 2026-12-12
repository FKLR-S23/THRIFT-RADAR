'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../../src/core');

/** Creates a core instance on a fresh temporary data folder. */
function makeCore(opts = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thrift-radar-test-'));
  const delivered = [];
  const core = createCore({
    dataDir,
    deliverNative: (n) => delivered.push(n),
    fetchImpl: opts.fetchImpl || (async () => { throw new Error('network disabled in tests'); }),
    ...opts,
  });
  return {
    core,
    dataDir,
    delivered,
    cleanup() {
      try {
        core.close();
      } catch {
        /* already closed */
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** A tiny valid 1×1 PNG. */
const PNG_1PX = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8cfc0000003010100c9fe92ef0000000049454e44ae426082',
  'hex'
);

module.exports = { makeCore, PNG_1PX };
