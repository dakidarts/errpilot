import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractLocation, buildAnnotation, detectCiRuntime, resolveCiAdapter } from '../src/ci.js';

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

test('detectCiRuntime detects GitLab from env', () => {
  const runtime = detectCiRuntime({ env: { GITLAB_CI: 'true' } });
  assert.equal(runtime.resolved, 'gitlab');
  assert.equal(runtime.isCi, true);
});

test('detectCiRuntime supports explicit provider override', () => {
  const runtime = detectCiRuntime({ requestedProvider: 'azure' });
  assert.equal(runtime.resolved, 'azure');
  assert.equal(runtime.reason, 'explicit');
});

test('resolveCiAdapter falls back to GitHub emitter for manual --ci outside CI env', () => {
  const ci = resolveCiAdapter({ enabled: true, env: {} });
  assert.equal(ci.enabled, true);
  assert.equal(ci.provider, 'github');
});

test('buildAnnotation emits azure format', () => {
  const line = buildAnnotation({
    level: 'error',
    message: 'Bad ; line',
    file: 'src/app.js',
    line: 10,
    col: 2,
    provider: 'azure',
  });
  assert.equal(line, '##vso[task.logissue type=error;sourcepath=src/app.js;linenumber=10;columnnumber=2;]Bad %3B line');
});

test('buildAnnotation emits teamcity format', () => {
  const line = buildAnnotation({
    level: 'warning',
    message: 'Oops',
    file: 'src/app.js',
    line: 4,
    col: 2,
    provider: 'teamcity',
  });
  assert.equal(line, "##teamcity[message text='Oops (src/app.js:4:2)' status='WARNING']");
});
