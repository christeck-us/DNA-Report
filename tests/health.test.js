const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { HealthEngine } = require('../js/health-engine.js');

const healthData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/health-panel.json'), 'utf-8'));
const engine = new HealthEngine(healthData);

// Empty data
const result = engine.analyze(new Map());
assert.ok(result);
assert.ok(Array.isArray(result.categories));
