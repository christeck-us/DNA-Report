const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROHEngine = require('../js/roh-engine.js');

const geneticMap = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/genetic-map-lite.json'), 'utf-8'));
const engine = new ROHEngine(geneticMap);

// 1. Test basic interpolation
const cm1 = engine.bpToCm(1, 1000000);
const cm2 = engine.bpToCm(1, 20000000);
assert.ok(cm1 > 0, 'cM should be greater than 0');
assert.ok(cm2 > cm1, 'cM should increase monotonically with bp position');

// 2. Test empty / normal dataset
const mockEmpty = { chromosomes: new Map() };
const resEmpty = engine.run(mockEmpty);
assert.strictEqual(resEmpty.segments.length, 0);
assert.strictEqual(resEmpty.froh, 0);
assert.strictEqual(resEmpty.isRelated, false);

// 3. Test synthetic homozygous run on Chromosome 1
const snps = [];
for (let pos = 1000000; pos <= 15000000; pos += 50000) {
  snps.push({
    position: pos,
    genotype: 'AA',
    allele1: 'A',
    allele2: 'A'
  });
}
const mockChrMap = new Map();
mockChrMap.set('1', snps);

const resHomo = engine.run({ chromosomes: mockChrMap });
assert.strictEqual(resHomo.segments.length, 1, 'Should detect 1 continuous homozygous segment');
assert.ok(resHomo.totalLengthCm >= 5.0, 'Segment should have length >= 5 cM');
assert.ok(resHomo.froh > 0, 'F_ROH should be positive');
