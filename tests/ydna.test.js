const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { YDNAEngine } = require('../js/ydna-engine.js');

const treeData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/ytree.json'), 'utf-8'));
const engine = new YDNAEngine(treeData);

// Empty data
const result = engine.classify(new Map());
assert.ok(result);
assert.ok(result.haplogroup);
