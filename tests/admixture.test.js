const assert = require('assert');
const fs = require('fs');
const path = require('path');
const AdmixtureEngine = require('../js/admixture-engine.js');

const k36Data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/admixture-k36.json'), 'utf-8'));
const posData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/snp-positions.json'), 'utf-8'));

const engine = new AdmixtureEngine(k36Data, posData);

// Empty data
const result = engine.analyze(new Map());
// Admixture engine returns null if validSnpsCount === 0
assert.strictEqual(result, null);
