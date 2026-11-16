import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writePrivateJson } from '../src/storage.js';

test('writePrivateJson uses owner-only modes and valid JSON', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-storage-'));
  try {
    const dir = path.join(root, 'state');
    const file = path.join(dir, 'history.json');
    writePrivateJson(file, { events: [1, 2, 3] });
    assert.equal(statSync(dir).mode & 0o777, 0o700);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { events: [1, 2, 3] });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
