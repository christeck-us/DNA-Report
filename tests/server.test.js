const assert = require('assert');
const http = require('http');
const server = require('../server.js');

const TEST_PORT = 8092;

server.listen(TEST_PORT, () => {
  // Test 1: Valid static file returns 200
  http.get(`http://localhost:${TEST_PORT}/package.json`, (res) => {
    assert.strictEqual(res.statusCode, 200, 'package.json should return 200');
    assert.strictEqual(res.headers['x-content-type-options'], 'nosniff', 'Should include nosniff header');

    // Test 2: Path Traversal attempt returns 403 or 404
    http.get(`http://localhost:${TEST_PORT}/../../../../etc/hosts`, (res2) => {
      assert.ok(res2.statusCode === 403 || res2.statusCode === 404, 'Path traversal should be blocked');

      // Test 3: Invalid HTTP method returns 405
      const req = http.request(`http://localhost:${TEST_PORT}/package.json`, { method: 'POST' }, (res3) => {
        assert.strictEqual(res3.statusCode, 405, 'POST method should return 405');
        server.close();
      });
      req.end();
    });
  });
});
