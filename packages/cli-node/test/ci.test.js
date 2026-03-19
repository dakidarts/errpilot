import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractLocation, buildAnnotation } from '../src/ci.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedCasesPath = path.resolve(__dirname, '../../../fixtures/shared/ci-location-cases.json');
const cases = JSON.parse(fs.readFileSync(sharedCasesPath, 'utf8'));

for (const c of cases) {
  test(`extractLocation: ${c.name}`, () => {
    const loc = extractLocation(c.text);
    assert.equal(loc.file, c.expect.file);
    assert.equal(loc.line, c.expect.line);
    if (c.expect.col !== undefined) assert.equal(loc.col, c.expect.col);
  });
}

test('buildAnnotation encodes values', () => {
  const line = buildAnnotation({
    level: 'error',
    message: 'Bad % line\nNext',
    file: 'src/app.js',
    line: 10,
    col: 2,
  });

  assert.equal(line, '::error file=src/app.js,line=10,col=2::Bad %25 line%0ANext');
});
