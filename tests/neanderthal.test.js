const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { NeanderthalEngine } = require('../js/neanderthal-engine.js');

const snpData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/neanderthal-snps.json'), 'utf-8'));
const engine = new NeanderthalEngine(snpData);

// Empty data
const result = engine.analyze(new Map());
assert.ok(result);
assert.strictEqual(result.found, 0);
assert.strictEqual(result.neanderthalVariants.length, 0);
