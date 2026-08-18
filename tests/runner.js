const fs = require('fs');
const path = require('path');

console.log('🧬 DNA-Report Test Suite');
console.log('------------------------');

const testFiles = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'));
let passed = 0;
let failed = 0;

for (const file of testFiles) {
  try {
    require(path.join(__dirname, file));
    console.log(`✅ ${file}`);
    passed++;
  } catch (err) {
    console.error(`❌ ${file} FAILED:`);
    console.error(err);
    failed++;
  }
}

console.log('------------------------');
console.log(`Completed: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
