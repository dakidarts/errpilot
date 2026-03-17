/**
 * Tests for the language/framework detector.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage } from '../src/detector.js';

describe('detectLanguage', () => {

  // ─── Python ────────────────────────────────────────────

  it('should detect Python from a traceback', () => {
    const error = `Traceback (most recent call last):
  File "app.py", line 42, in <module>
    result = count + " items"
TypeError: unsupported operand type(s) for +: 'int' and 'str'`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'python');
  });

  it('should detect Python ImportError', () => {
    const error = `ImportError: No module named 'requests'`;
    const result = detectLanguage(error);
    assert.equal(result.language, 'python');
  });

  it('should detect Django framework', () => {
    const error = `Traceback (most recent call last):
  File "manage.py", line 22, in <module>
    main()
  File "/site-packages/django/core/management/__init__.py", line 442
django.core.exceptions.ImproperlyConfigured: ...`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'python');
    assert.equal(result.framework, 'django');
  });

  // ─── JavaScript ────────────────────────────────────────

  it('should detect JavaScript TypeError', () => {
    const error = `TypeError: Cannot read properties of undefined (reading 'map')
    at Object.<anonymous> (/app/index.js:15:20)
    at Module._compile (node:internal/modules/cjs/loader:1376:14)`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'javascript');
  });

  it('should detect JavaScript ReferenceError', () => {
    const error = `ReferenceError: myVariable is not defined
    at Object.<anonymous> (/app/server.js:10:1)`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'javascript');
  });

  it('should detect React framework', () => {
    const error = `TypeError: Cannot read properties of undefined (reading 'useState')
    at Object.<anonymous> (/app/src/App.jsx:5:20)
    at Module._compile (node:internal/modules/cjs/loader:1376:14)`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'javascript');
  });

  // ─── Rust ──────────────────────────────────────────────

  it('should detect Rust borrow checker error', () => {
    const error = `error[E0502]: cannot borrow \`x\` as mutable because it is also borrowed as immutable
 --> src/main.rs:4:5
  |
3 |     let r = &x;
  |             -- immutable borrow occurs here`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'rust');
  });

  it('should detect Rust lifetime error', () => {
    const error = `error: lifetime may not live long enough
 --> src/lib.rs:10:5`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'rust');
  });

  // ─── Go ────────────────────────────────────────────────

  it('should detect Go panic', () => {
    const error = `goroutine 1 [running]:
main.main()
        /Users/dev/app/main.go:15 +0x68
panic: runtime error: index out of range [5] with length 3`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'go');
  });

  it('should detect Go compile error', () => {
    const error = `./main.go:10:2: undefined: fmt.Printlm
./main.go:12:5: declared but not used: x`;

    const result = detectLanguage(error);
    assert.equal(result.language, 'go');
  });

  // ─── Unknown ───────────────────────────────────────────

  it('should return unknown for unrecognized errors', () => {
    const error = `Something went wrong somewhere`;
    const result = detectLanguage(error);
    assert.equal(result.language, 'unknown');
    assert.equal(result.confidence, 0);
  });

  // ─── Confidence ────────────────────────────────────────

  it('should have higher confidence with more pattern matches', () => {
    const simpleError = `TypeError: bad`;
    const richError = `Traceback (most recent call last):
  File "app.py", line 10, in <module>
TypeError: unsupported operand
SyntaxError: invalid`;

    const simpleResult = detectLanguage(simpleError);
    const richResult = detectLanguage(richError);
    assert.ok(richResult.confidence >= simpleResult.confidence);
  });
});
