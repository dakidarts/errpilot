import test from 'node:test';
import assert from 'node:assert/strict';
import { extractLocation, buildAnnotation } from '../src/ci.js';

const cases = [
  {
    name: 'python traceback',
    text: 'Traceback (most recent call last):\n  File "app.py", line 42, in <module>\n    1/0\nZeroDivisionError: division by zero',
    expect: { file: 'app.py', line: 42 },
  },
  {
    name: 'js stack',
    text: 'TypeError: x is not a function\n    at foo (/app/index.js:12:34)',
    expect: { file: '/app/index.js', line: 12, col: 34 },
  },
  {
    name: 'rust arrow',
    text: 'error[E0425]: cannot find value `x` in this scope\n  --> src/main.rs:5:9',
    expect: { file: 'src/main.rs', line: 5, col: 9 },
  },
  {
    name: 'go file',
    text: 'panic: runtime error: invalid memory address\nmain.go:88',
    expect: { file: 'main.go', line: 88 },
  },
  {
    name: 'java',
    text: 'Exception in thread "main" java.lang.NullPointerException\n    at Foo.main(Foo.java:123)',
    expect: { file: 'Foo.java', line: 123 },
  },
];

for (const c of cases) {
  test(`extractLocation: ${c.name}`, () => {
    const loc = extractLocation(c.text);
    assert.equal(loc.file, c.expect.file);
    assert.equal(loc.line, c.expect.line);
    if (c.expect.col !== undefined) assert.equal(loc.col, c.expect.col);
  });
}

test('buildAnnotation encodes values', () => {
  const line = buildAnnotation({
    level: 'error',
    message: 'Bad % line\nNext',
    file: 'src/app.js',
    line: 10,
    col: 2,
  });

  assert.equal(line, '::error file=src/app.js,line=10,col=2::Bad %25 line%0ANext');
});
