import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  runEvalBench,
  parseVariantSpec,
  listEvalReports,
  loadEvalReport,
} from '../src/eval-bench.js';

async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-eval-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('parseVariantSpec parses named provider/model variant', () => {
  const parsed = parseVariantSpec('fast=openai:gpt-4.1-mini');
  assert.equal(parsed.name, 'fast');
  assert.equal(parsed.options.provider, 'openai');
  assert.equal(parsed.options.model, 'gpt-4.1-mini');
});

test('runEvalBench scores corpus and picks winner', async () => {
  await withTempDir(async (dir) => {
    const corpusPath = path.join(dir, 'corpus.json');
    fs.writeFileSync(corpusPath, JSON.stringify([
      { id: 'a', input: 'first', expectContains: ['alpha'] },
      { id: 'b', input: 'second', expectContains: ['beta'] },
    ]), 'utf8');

    const report = await runEvalBench({
      corpusFile: corpusPath,
      mode: 'analyze',
      profile: 'standard',
      rootDir: dir,
      persist: false,
      variants: [
        { name: 'good', options: {} },
        { name: 'bad', options: {} },
      ],
      analyzeFn: async (input) => ({
        raw: input === 'first' || input === 'second'
          ? 'alpha beta'
          : '',
      }),
    });

    assert.equal(report.corpusSize, 2);
    assert.equal(report.executedCases, 2);
    assert.equal(report.variants.length, 2);
    assert.equal(report.winner?.name, 'good');
    assert.equal(typeof report.variants[0].passRate, 'number');
  });
});

test('runEvalBench quick profile limits executed cases', async () => {
  await withTempDir(async (dir) => {
    const corpus = Array.from({ length: 20 }).map((_, idx) => ({
      id: `case-${idx + 1}`,
      input: `error ${idx + 1}`,
      expectContains: ['ok'],
    }));
    const corpusPath = path.join(dir, 'corpus.json');
    fs.writeFileSync(corpusPath, JSON.stringify(corpus), 'utf8');

    const report = await runEvalBench({
      corpusFile: corpusPath,
      mode: 'analyze',
      profile: 'quick',
      rootDir: dir,
      persist: false,
      analyzeFn: async () => ({ raw: 'ok' }),
    });

    assert.equal(report.corpusSize, 20);
    assert.equal(report.executedCases, 12);
  });
});

test('persisted reports can be listed and loaded', async () => {
  await withTempDir(async (dir) => {
    const corpusPath = path.join(dir, 'corpus.json');
    fs.writeFileSync(corpusPath, JSON.stringify([
      { id: 'one', input: 'error one', expectContains: ['fix'] },
    ]), 'utf8');

    const report = await runEvalBench({
      corpusFile: corpusPath,
      mode: 'analyze',
      rootDir: dir,
      persist: true,
      analyzeFn: async () => ({ raw: 'fix' }),
    });

    assert.ok(report.reportPath);
    const listed = listEvalReports({ rootDir: dir, limit: 5 });
    assert.ok(listed.length >= 1);

    const loaded = loadEvalReport({ rootDir: dir, timestamp: listed[0].id });
    assert.equal(loaded.mode, 'analyze');
    assert.equal(loaded.corpusSize, 1);
  });
});
