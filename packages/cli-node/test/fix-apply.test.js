import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLI_PATH = path.join(import.meta.dirname, '..', 'bin', 'errpilot.js');

const FIX_RESPONSE = [
  '🛠 Fix Summary:',
  '- add the two numbers',
  '',
  '✅ Why this fix is safe:',
  '- explicit conversion',
  '',
  '📁 Patched Files:',
  'FILE: app.py',
  '',
  '🧾 Diff:',
  'diff --git a/app.py b/app.py',
  '--- a/app.py',
  '+++ b/app.py',
  '@@ -1,3 +1,3 @@',
  ' def add(a, b):',
  '-    return a - b',
  '+    return int(a) + int(b)',
  ' ',
  '',
  '🧪 Tests:',
  'Run pytest.',
  '',
  '⚠️ Notes:',
  'None.',
].join('\n');

test('fix --apply applies a patch whose final hunk line is a blank context line', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-fix-apply-'));
  const file = path.join(root, 'app.py');
  const logFile = path.join(root, 'error.log');
  writeFileSync(file, 'def add(a, b):\n    return a - b\n\nresult = add(2, 3)\nprint(result)\n', 'utf8');
  writeFileSync(logFile, 'Traceback (most recent call last):\n  File "app.py", line 2, in add\n    return a - b\nTypeError: unsupported operand type(s)\n', 'utf8');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: root });

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: FIX_RESPONSE } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const child = spawn(process.execPath, [
    CLI_PATH,
    'fix', logFile,
    '--apply',
    '--no-cache',
    '--no-provider-auto-fallback',
    '--provider', 'openai',
    '--model', 'gpt-test',
    '--api-key', 'sk-test',
    '--base-url', baseUrl,
  ], {
    cwd: root,
    env: { ...process.env, ERRPILOT_CONFIG_DIR: path.join(root, '.config'), HOME: root },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ status: null, signal: 'SIGKILL' });
    }, 30000);
    child.on('exit', (status, signal) => {
      clearTimeout(timer);
      resolve({ status, signal });
    });
  });

  assert.equal(result.status, 0, `${stdout}\n${stderr}\nsignal=${result.signal}`);
  assert.match(readFileSync(file, 'utf8'), /return int\(a\) \+ int\(b\)/);
});
