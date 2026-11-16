import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStructuredResponse, parseFixResponse } from '../src/formatter.js';

test('parseStructuredResponse captures the error type and sections', () => {
  const parsed = parseStructuredResponse(`❌ TypeError Detected

🧠 What it means:
Adding a string and a number.

📍 Why it happened:
The value is an int.

💡 Fix:
str(value)

⚡ Pro Tip:
Use f-strings.`);
  assert.equal(parsed.error_detected, 'TypeError Detected');
  assert.equal(parsed.what_happened, 'Adding a string and a number.');
  assert.equal(parsed.why_happened, 'The value is an int.');
  assert.equal(parsed.how_to_fix, 'str(value)');
  assert.equal(parsed.pro_tip, 'Use f-strings.');
});

test('parseFixResponse captures patch sections', () => {
  const parsed = parseFixResponse(`🛠 Fix Summary:
- change one

✅ Why this fix is safe:
- no behavior change

📁 Patched Files:
FILE: app.py
print(1)

🧾 Diff:
--- a/app.py
+++ b/app.py`);
  assert.equal(parsed.fix_summary, '- change one');
  assert.equal(parsed.fix_safe, '- no behavior change');
  assert.ok(parsed.patched_files.includes('FILE: app.py'));
  assert.ok(parsed.diff.startsWith('--- a/app.py'));
});
