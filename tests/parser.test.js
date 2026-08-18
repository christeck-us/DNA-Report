const assert = require('assert');
const fs = require('fs');
const path = require('path');
const DNAParser = require('../js/parser.js');

const parser = new DNAParser();

// 1. Test build detection
const sampleGRCh37 = [
  "# rsid\tchromosome\tposition\tgenotype",
  "rs123\t1\t1000\tAA"
];
assert.strictEqual(parser.detectBuild(sampleGRCh37).build, 'GRCh37');

// 2. Test parse handles empty gracefully
const parsedEmpty = parser.parse("", "test.txt");
assert.strictEqual(parsedEmpty.snps.length, 0);

// 3. Test parse valid synthetic line
const data = `rs1\t1\t100\tAG\nrs2\tY\t200\tT\nrs3\tMT\t300\tC`;
const parsed = parser.parse(data, 'test.txt');
assert.strictEqual(parsed.snps.length, 3);
assert.strictEqual(parsed.chromosomes.get('1').length, 1);
assert.strictEqual(parsed.chromosomes.get('Y')[0].genotype, 'TT'); // haploid T -> TT
assert.strictEqual(parsed.chromosomes.get('MT')[0].genotype, 'CC'); // haploid C -> CC

// 4. Test Ancestry fixture
const ancestryText = fs.readFileSync(path.join(__dirname, 'fixtures/ancestry_mock.txt'), 'utf-8');
const parsedAncestry = parser.parse(ancestryText, 'ancestry_mock.txt');
assert.strictEqual(parsedAncestry.metadata.format, 'ANCESTRY_V1');
assert.ok(parsedAncestry.snps.length >= 8);
assert.ok(parsedAncestry.snpMap.has('rs1801133'));

// 5. Test 23andMe fixture
const text23 = fs.readFileSync(path.join(__dirname, 'fixtures/23andme_mock.txt'), 'utf-8');
const parsed23 = parser.parse(text23, '23andme_mock.txt');
assert.strictEqual(parsed23.metadata.format, '23ANDME');
assert.ok(parsed23.snps.length >= 6);

// 6. Test MyHeritage fixture
const myhText = fs.readFileSync(path.join(__dirname, 'fixtures/myheritage_mock.txt'), 'utf-8');
const parsedMyh = parser.parse(myhText, 'myheritage_mock.txt');
assert.strictEqual(parsedMyh.metadata.format, 'MYHERITAGE');
assert.ok(parsedMyh.snps.length >= 6);

// 7. Test FTDNA fixture
const ftdnaText = fs.readFileSync(path.join(__dirname, 'fixtures/ftdna_mock.csv'), 'utf-8');
const parsedFtdna = parser.parse(ftdnaText, 'ftdna_mock.csv');
assert.strictEqual(parsedFtdna.metadata.format, 'FTDNA');
assert.ok(parsedFtdna.snps.length >= 5);

// 8. Test VCF fixture
const vcfText = fs.readFileSync(path.join(__dirname, 'fixtures/vcf_mock.vcf'), 'utf-8');
const parsedVcf = parser.parse(vcfText, 'vcf_mock.vcf');
assert.strictEqual(parsedVcf.metadata.format, 'VCF');
assert.ok(parsedVcf.snps.length >= 5);
