import test from 'node:test';
import assert from 'node:assert/strict';
import { redactText } from '../src/redact.js';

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
