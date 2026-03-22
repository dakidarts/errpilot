import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  collectSyntaxDiagnostics,
  buildSyntaxCheckerStatusLine,
  buildSyntaxDiagnosticsContext,
} from '../src/syntax-checkers.js';

test('collectSyntaxDiagnostics uses node --check for JavaScript syntax issues', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-js-'));
  const file = path.join(root, 'broken.js');
  writeFileSync(file, 'function demo() {\n  console.log("x"\n}\n', 'utf8');

  const diagnostics = await collectSyntaxDiagnostics(`${file}:2:1`, {
    cwd: root,
    languageHint: 'javascript',
  });

  assert.equal(diagnostics.language, 'javascript');
  assert.equal(diagnostics.filePath, file);
  assert.equal(typeof diagnostics.checkerStatus, 'string');
  assert.ok(diagnostics.checkerStatus.toLowerCase().includes('node'));
  assert.ok(Array.isArray(diagnostics.runs));
  assert.ok(diagnostics.runs.some((item) => String(item.command || '').includes('node')));
});

test('buildSyntaxCheckerStatusLine aggregates checker counts', () => {
  const status = buildSyntaxCheckerStatusLine({
    issues: [
      { source: 'tsc', message: 'a', line: 1, column: 1 },
      { source: 'tsc', message: 'b', line: 2, column: 1 },
      { source: 'node', message: 'c', line: 3, column: 1 },
    ],
  });
  assert.ok(status.includes('tsc (2)'));
  assert.ok(status.includes('node'));
});

test('collectSyntaxDiagnostics returns no-file when no candidate file exists', async () => {
  const diagnostics = await collectSyntaxDiagnostics('SyntaxError: unexpected token without path', {
    cwd: process.cwd(),
    languageHint: 'javascript',
  });
  assert.equal(diagnostics.reason, 'no-file');
  assert.equal(Array.isArray(diagnostics.issues), true);
  assert.equal(diagnostics.issues.length, 0);
});

test('buildSyntaxDiagnosticsContext renders findings', () => {
  const context = buildSyntaxDiagnosticsContext({
    checkerStatus: 'Syntax checkers: tsc',
    filePath: '/tmp/example.ts',
    issues: [
      { line: 4, column: 2, source: 'tsc', code: 'TS1005', message: "';' expected" },
    ],
  });
  assert.ok(context.includes('ErrPilot syntax diagnostics'));
  assert.ok(context.includes('TS1005'));
});
