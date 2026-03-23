import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import {
  redactText,
  getRedactObservability,
  clearRedactHistory,
  listRedactEvents,
} from '../src/redact.js';

async function withHistoryFile(name, fn) {
  const historyFile = path.join(
    os.tmpdir(),
    `errpilot-redact-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  const prev = process.env.ERRPILOT_REDACT_HISTORY_FILE;
  process.env.ERRPILOT_REDACT_HISTORY_FILE = historyFile;
  try {
    await fn(historyFile);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_REDACT_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_REDACT_HISTORY_FILE;
    try {
      rmSync(historyFile, { force: true });
    } catch {
      // no-op
    }
  }
}

test('redacts common secret patterns', () => {
  const input = [
    'OPENAI=sk-proj-1234567890abcdefghijklmnop',
    'GITHUB=gho_1234567890123456789012345678901234',
    'Authorization: Bearer verylongtokenvalue1234567890',
    'aws_secret_access_key=abcdABCD1234abcdABCD1234abcdABCD1234abcd',
  ].join('\n');
  const out = redactText(input);
  assert.match(out.redacted, /\[REDACTED:openai_key\]/);
  assert.match(out.redacted, /\[REDACTED:github_token\]/);
  assert.match(out.redacted, /\[REDACTED:bearer_token\]/);
  assert.match(out.redacted, /\[REDACTED:aws_secret_key\]/);
  assert.ok(out.redactedCount >= 4);
});

test('does not redact regular stack trace content', () => {
  const input = 'TypeError: x is not a function\n    at foo (/app/index.js:12:34)';
  const out = redactText(input);
  assert.equal(out.redacted, input);
  assert.equal(out.redactedCount, 0);
});

test('redaction observability records events and clear works', async () => {
  await withHistoryFile('history', async () => {
    clearRedactHistory();
    const out = redactText(
      'OPENAI=sk-proj-1234567890abcdefghijklmnop hello@example.com',
      {
        redactEnabled: true,
        redactEmails: true,
        record: true,
        command: 'analyze',
        mode: 'analyze',
        source: 'test-node',
      },
    );
    assert.equal(out.changed, true);
    assert.ok(out.redactedCount >= 2);
    const snapshot = getRedactObservability({ top: 3, recent: 3, source: 'test-node' });
    assert.equal(snapshot.summary.total, 1);
    assert.equal(snapshot.summary.changed, 1);
    assert.ok(snapshot.summary.totalRedactions >= 2);
    assert.equal(listRedactEvents({ limit: 1, source: 'test-node' }).length, 1);
    clearRedactHistory();
    const empty = getRedactObservability({ source: 'test-node' });
    assert.equal(empty.summary.total, 0);
  });
});
