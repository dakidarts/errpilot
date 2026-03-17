import test from 'node:test';
import assert from 'node:assert/strict';
import { extractErrorBlocks } from '../src/batch.js';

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
