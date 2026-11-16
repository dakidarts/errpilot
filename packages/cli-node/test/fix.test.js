import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFixContext, buildPwdContext, extractFileReferences } from '../src/fix.js';

function makeProject() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-fix-'));
  mkdirSync(path.join(root, 'src'), { recursive: true });
  mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(path.join(root, 'src', 'a.py'), 'first\nsecond = 1\nthird\n', 'utf8');
  writeFileSync(path.join(root, 'src', 'b.py'), 'alpha\nbeta\ngamma\n', 'utf8');
  writeFileSync(path.join(root, 'package.json'), '{"name":"fixture"}\n', 'utf8');
  writeFileSync(path.join(root, 'secret.txt'), 'do not include\n', 'utf8');
  writeFileSync(path.join(root, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;\n', 'utf8');
  return root;
}

function makeLog() {
  return [
    'Traceback (most recent call last):',
    '  File "src/a.py", line 2, in <module>',
    '    second = 1',
    'TypeError: first',
    '',
    'Traceback (most recent call last):',
    '  File "src/b.py", line 3, in <module>',
    '    gamma',
    'ValueError: second',
  ].join('\n');
}

test('extractFileReferences handles Python, JS, Go, and Rust locations', () => {
  const refs = extractFileReferences([
    'File "app.py", line 42, in <module>',
    'at fn (src/app.js:12:4)',
    'main.go:9',
    '--> src/main.rs:7:3',
    'C:\\work\\app.cpp:18',
  ].join('\n'));
  assert.deepEqual(refs.map((ref) => ref.file), ['app.py', 'src/app.js', 'main.go', 'src/main.rs', 'C:\\work\\app.cpp']);
  assert.equal(refs[0].line, 42);
  assert.equal(refs[1].col, 4);
  assert.equal(refs[2].line, 9);
  assert.equal(refs[3].line, 7);
});

test('buildFixContext uses zero-based block selection and includes referenced files', async (t) => {
  const root = makeProject();
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const first = await buildFixContext({ logText: makeLog(), baseDir: root, options: { block: 0 } });
  assert.match(first.errorBlock, /TypeError: first/);
  assert.equal(first.fileContexts[0].file, 'src/a.py');
  assert.equal(first.fileContexts[0].line, 2);
  assert.match(first.contextText, /second = 1/);

  const second = await buildFixContext({ logText: makeLog(), baseDir: root, options: { block: 1 } });
  assert.match(second.errorBlock, /ValueError: second/);
  assert.equal(second.fileContexts[0].file, 'src/b.py');
  assert.match(second.contextText, /gamma/);

  const clamped = await buildFixContext({ logText: makeLog(), baseDir: root, options: { block: 99 } });
  assert.match(clamped.errorBlock, /ValueError: second/);
});

test('buildFixContext adds explicit includes and respects maxFiles', async (t) => {
  const root = makeProject();
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = await buildFixContext({
    logText: 'TypeError: no stack reference',
    baseDir: root,
    options: { include: ['package.json', 'secret.txt'], maxFiles: 2 },
  });
  assert.equal(result.fileContexts.length, 2);
  assert.match(result.contextText, /package\.json/);
  assert.match(result.contextText, /secret\.txt/);
});

test('buildFixContext never follows symlinks outside the project', async (t) => {
  const root = makeProject();
  const outside = mkdtempSync(path.join(os.tmpdir(), 'errpilot-fix-outside-'));
  writeFileSync(path.join(outside, 'secret.txt'), 'outside secret\n', 'utf8');
  symlinkSync(outside, path.join(root, 'linked'));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  const result = await buildFixContext({
    logText: 'Traceback (most recent call last):\n  File "linked/secret.txt", line 1, in <module>\nValueError: nope',
    baseDir: root,
  });
  assert.equal(result.fileContexts[0].missing, true);
  assert.match(result.fileContexts[0].error, /escapes project root/);
  assert.doesNotMatch(result.contextText, /outside secret/);
});

test('buildFixContext rejects absolute paths outside the project', async (t) => {
  const root = makeProject();
  const outsideFile = path.join(os.tmpdir(), `errpilot-outside-${Date.now()}.py`);
  writeFileSync(outsideFile, 'outside\n', 'utf8');
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outsideFile, { force: true });
  });

  const result = await buildFixContext({
    logText: `Traceback (most recent call last):\n  File "${outsideFile}", line 1, in <module>\nValueError: nope`,
    baseDir: root,
  });
  assert.equal(result.fileContexts[0].missing, true);
  assert.match(result.fileContexts[0].error, /escapes project root/);
});

test('buildFixContext switches to snippets for large files', async (t) => {
  const root = makeProject();
  const lines = Array.from({ length: 200 }, (_, index) => `line-${index + 1}`).join('\n');
  writeFileSync(path.join(root, 'large.py'), `${lines}\n`, 'utf8');
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = await buildFixContext({
    logText: 'Traceback (most recent call last):\n  File "large.py", line 100, in <module>\nValueError: nope',
    baseDir: root,
    options: { maxFileBytes: 100, contextLines: 3 },
  });
  assert.equal(result.fileContexts[0].context.mode, 'snippet');
  assert.ok(result.fileContexts[0].context.startLine <= 100);
  assert.ok(result.fileContexts[0].context.endLine >= 100);
  assert.match(result.contextText, /line-100/);
});

test('buildPwdContext discovers allowed files, excludes node_modules, and caps files', async (t) => {
  const root = makeProject();
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const result = await buildPwdContext({
    baseDir: root,
    discover: true,
    options: { maxFiles: 3 },
  });
  assert.ok(result.files.length <= 3);
  assert.ok(result.files.every((entry) => !entry.file.includes('node_modules')));
  assert.ok(result.files.every((entry) => !entry.missing));
  assert.ok(result.totalBytes > 0);
  assert.match(result.contextText, /Project root:/);
  assert.ok(result.detectionText.length > 0);
});
