import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import chalk from 'chalk';
import { formatJsonResponse, formatFixJsonResponse, formatResponse } from '../src/formatter.js';
import { buildAnnotation } from '../src/ci.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const goldenPath = path.join(__dirname, 'fixtures', 'golden-output.json');
const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));

test('golden: json formatter output shape', () => {
  const raw = golden.analysisRaw.replace(/\\n/g, '\n');
  const output = formatJsonResponse(raw, { provider: 'openai', model: 'gpt-x' });
  const parsed = JSON.parse(output);
  assert.equal(parsed.meta.provider, 'openai');
  assert.equal(parsed.sections.error_detected, 'Error Detected:\nTypeError');
  assert.equal(parsed.sections.what_happened, 'Something failed.');
  assert.equal(parsed.sections.how_to_fix, 'Convert value to string.');
});

test('golden: fix json formatter output shape', () => {
  const raw = [
    '🛠 Fix Summary:',
    '- Change one line',
    '',
    '✅ Why this fix is safe:',
    '- Scoped change',
    '',
    '📁 Patched Files:',
    'FILE: src/app.js',
    'const x = String(1);',
    '',
    '🧾 Diff:',
    'diff --git a/src/app.js b/src/app.js',
    '',
    '🧪 Tests:',
    'Not run',
    '',
    '⚠️ Notes:',
    'None',
  ].join('\n');
  const output = formatFixJsonResponse(raw, { provider: 'ollama' });
  const parsed = JSON.parse(output);
  assert.equal(parsed.meta.provider, 'ollama');
  assert.match(parsed.sections.fix_summary, /Change one line/);
  assert.match(parsed.sections.diff, /diff --git/);
});

test('golden: compact response formatter is stable without ANSI', () => {
  const previous = chalk.level;
  chalk.level = 0;
  try {
    const out = formatResponse(golden.analysisRaw, { compact: true, highlight: false, theme: 'mono' });
    assert.match(out, /Error Detected/);
    assert.match(out, /What it means/);
    assert.match(out, /Pro Tip/);
  } finally {
    chalk.level = previous;
  }
});

test('golden: ci annotation output', () => {
  const line = buildAnnotation({
    level: 'error',
    message: 'Bad % line\nNext',
    file: 'src/app.js',
    line: 10,
    col: 2,
  });
  assert.equal(line, golden.expectedAnnotation);
});
