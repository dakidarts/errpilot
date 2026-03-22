import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractErrorBlocks,
  extractBatchFromInputs,
  getBatchObservability,
  listBatchEvents,
  clearBatchHistory,
} from '../src/batch.js';

const logText = [
  'INFO starting build',
  'Traceback (most recent call last):',
  '  File "app.py", line 1, in <module>',
  '    1/0',
  'ZeroDivisionError: division by zero',
  'INFO continuing',
  'TypeError: x is not a function',
  '    at foo (/app/index.js:12:34)',
  'INFO done',
].join('\n');

test('extractErrorBlocks splits multiple errors', () => {
  const blocks = extractErrorBlocks(logText, { maxBlocks: 10, maxLinesPerBlock: 50 });
  assert.equal(blocks.length, 2);
  assert.ok(blocks[0].startsWith('Traceback (most recent call last):'));
  assert.ok(blocks[1].startsWith('TypeError: x is not a function'));
});

test('extractErrorBlocks respects maxBlocks', () => {
  const blocks = extractErrorBlocks(logText, { maxBlocks: 1, maxLinesPerBlock: 50 });
  assert.equal(blocks.length, 1);
});

test('extractErrorBlocks returns trimmed input when no markers', () => {
  const text = 'just a line\nsecond line';
  const blocks = extractErrorBlocks(text);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0], text);
});

test('extractErrorBlocks respects maxLinesPerBlock', () => {
  const long = ['Traceback (most recent call last):'];
  for (let i = 0; i < 200; i++) long.push(`line ${i}`);
  const blocks = extractErrorBlocks(long.join('\n'), { maxBlocks: 1, maxLinesPerBlock: 20 });
  const lines = blocks[0].split('\n');
  assert.ok(lines.length <= 20);
});

test('extractBatchFromInputs returns summary and records observability', () => {
  clearBatchHistory();
  const payload = extractBatchFromInputs([
    { source: 'a.log', text: logText },
    { source: 'b.log', text: 'panic: bad state\nINFO done' },
  ], {
    maxBlocks: 10,
    maxLinesPerBlock: 50,
    command: 'batch',
    mode: 'analyze',
    source: 'cli-node',
  });
  assert.ok(Array.isArray(payload.blocks));
  assert.ok(payload.blocks.length >= 2);
  assert.equal(payload.summary.totalInputs, 2);
  assert.ok(payload.summary.totalBlocks >= 2);
  const events = listBatchEvents({ limit: 5, command: 'batch' });
  assert.ok(events.length >= 1);
  assert.equal(events[0].command, 'batch');
  clearBatchHistory();
});

test('getBatchObservability returns top-level rollup', () => {
  clearBatchHistory();
  extractBatchFromInputs([{ source: 'ci.log', text: 'TypeError: boom' }], {
    command: 'check',
    mode: 'analyze',
    source: 'cli-node',
  });
  const snapshot = getBatchObservability({ top: 3, recent: 5 });
  assert.ok(snapshot.summary.totalRuns >= 1);
  assert.ok(Array.isArray(snapshot.topCommands));
  assert.ok(Array.isArray(snapshot.topSources));
  clearBatchHistory();
});
