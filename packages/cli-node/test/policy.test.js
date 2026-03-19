import test from 'node:test';
import assert from 'node:assert/strict';
import { runPolicyChecks } from '../src/policy.js';

test('policy checks detect security and style violations', () => {
  const diff = [
    'diff --git a/app.js b/app.js',
    '+++ b/app.js',
    '@@ -1,2 +1,4 @@',
    '+process.env.NODE_TLS_REJECT_UNAUTHORIZED = 0',
    '+const veryLongLine = "' + 'x'.repeat(180) + '"',
  ].join('\n');

  const report = runPolicyChecks(diff, { maxLineLength: 120 });
  assert.ok(report.summary.total >= 2);
  assert.ok(report.summary.high >= 1);
});
