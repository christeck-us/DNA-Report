const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { MtDNAEngine } = require('../js/mtdna-engine.js');

const treeData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/mtree.json'), 'utf-8'));
const engine = new MtDNAEngine(treeData);

// Empty data
const result = engine.classify(new Map());
assert.ok(result);
assert.ok(result.haplogroup);
