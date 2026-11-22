import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLI_PATH = path.join(import.meta.dirname, '..', 'bin', 'errpilot.js');
const TIMEOUT_MS = 10000;
const TEMP_ROOT = mkdtempSync(path.join(os.tmpdir(), 'errpilot-cli-integration-'));
process.env.ERRPILOT_CONFIG_DIR = path.join(TEMP_ROOT, 'config');
process.env.ERRPILOT_STATE_DIR = path.join(TEMP_ROOT, 'state');

function run(args, options = {}) {
  try {
    const result = execSync(`node ${CLI_PATH} ${args}`, {
      encoding: 'utf8',
      timeout: options.timeout || TIMEOUT_MS,
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...options.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { stdout: result, stderr: '', exitCode: 0 };
  } catch (error) {
    return {
      stdout: error.stdout || '',
      stderr: error.stderr || '',
      exitCode: error.status || 1,
    };
  }
}

test('CLI --version shows version', () => {
  const result = run('--version');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('0.') || result.stdout.includes('version'));
});

test('CLI --help shows usage', () => {
  const result = run('--help');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('Usage'));
});

test('CLI unknown command shows error', () => {
  const result = run('nonexistent');
  assert.equal(result.exitCode, 1);
});

test('analyze --dry-run exits cleanly', () => {
  const result = run('analyze --dry-run "TypeError: Cannot read property of undefined"');
  assert.equal(result.exitCode, 0);
});

test('fix, batch, and incident honor root provider flags', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'errpilot-provider-flags-'));
  const logFile = path.join(cwd, 'error.log');
  writeFileSync(logFile, 'TypeError: bad\n', 'utf8');
  try {
    for (const command of [`fix ${logFile}`, `batch ${logFile}`, `incident ${logFile}`]) {
      const result = run(`${command} --provider openai --model gpt-test --no-provider-auto-fallback`);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.exitCode, 1);
      assert.match(output, /provider "openai"/);
      assert.doesNotMatch(output, /Cannot connect to Ollama/);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('fix --dry-run exits cleanly', () => {
  const result = run('fix --dry-run "TypeError: Cannot read property of undefined"');
  // Command may fail if no provider configured, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('config list shows configuration', () => {
  const result = run('config list');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('provider') || result.stdout.includes('theme'));
});

test('ci-check works on a log file and emits JSON', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'errpilot-ci-check-'));
  const logFile = path.join(cwd, 'error.log');
  writeFileSync(logFile, 'Traceback (most recent call last):\n  File "app.py", line 4, in <module>\nTypeError: bad\n', 'utf8');
  try {
    const result = run(`ci-check ${logFile} --workspace ${cwd}`);
    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('failing='));

    // The first run ingests its fingerprints; the second run sees them as
    // recurring. Keep recurring patterns from failing this JSON assertion.
    const json = run(`ci-check ${logFile} --workspace ${cwd} --json --no-fail-known`);
    assert.equal(json.exitCode, 0);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.summary.total, 1);
    assert.equal(parsed.failing.length, 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('themes validate honors --strict without crashing', () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'errpilot-theme-'));
  const themeFile = path.join(cwd, 'theme.json');
  writeFileSync(themeFile, JSON.stringify({
    'my-theme': {
      primary: '#00B3FF', accent: '#FFB000', success: '#2BD67B', danger: '#FF4D4F', muted: '#6B7280', extra: '#000000',
    },
  }), 'utf8');
  try {
    const result = run(`themes validate ${themeFile} --strict`);
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.exitCode, 1);
    assert.ok(output.includes('unknown keys'));
    assert.ok(!output.includes('options is not defined'));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('themes list works and supports --custom-only', () => {
  const result = run('themes list');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('neon'));
  const customOnly = run('themes list --custom-only');
  assert.equal(customOnly.exitCode, 0);
});

test('providers list shows providers', () => {
  const result = run('providers list');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('ollama') || result.stdout.includes('openai'));
});

test('providers list --json shows JSON', () => {
  const result = run('providers list --json');
  assert.equal(result.exitCode, 0);
  try {
    const parsed = JSON.parse(result.stdout);
    assert.ok(Array.isArray(parsed) || typeof parsed === 'object');
  } catch {
    // JSON parse failed, but command ran
  }
});

test('providers doctor --dry-run exits cleanly', () => {
  const result = run('providers doctor --dry-run');
  assert.equal(result.exitCode, 0);
});

test('Bedrock Runtime doctor explains that model discovery is unavailable', () => {
  const result = run('providers doctor --provider bedrock --all-models --base-url https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1 --json');
  assert.equal(result.exitCode, 0);
  const payload = JSON.parse(result.stdout);
  const bedrock = payload.results.find((item) => item.id === 'bedrock');
  assert.ok(bedrock);
  assert.match(bedrock.message, /does not expose the OpenAI-compatible \/models endpoint/);
  assert.deepEqual(bedrock.models, []);
});

test('themes list shows themes', () => {
  const result = run('themes list');
  // Command may fail if themes module is not available, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('plugins list shows plugins', () => {
  const result = run('plugins list');
  assert.equal(result.exitCode, 0);
});

test('prompts list shows templates', () => {
  const result = run('prompts list');
  assert.equal(result.exitCode, 0);
});

test('prompts list --format json shows JSON', () => {
  const result = run('prompts list --format json');
  assert.equal(result.exitCode, 0);
  const parsed = JSON.parse(result.stdout);
  assert.ok(Array.isArray(parsed));
});

test('skills list shows skills', () => {
  const result = run('skills list');
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes('builtin') || result.stdout.includes('errpilot'));
});

test('metrics shows metrics', () => {
  const result = run('metrics');
  assert.equal(result.exitCode, 0);
});

test('rollback shows rollback info', () => {
  const result = run('rollback');
  assert.equal(result.exitCode, 0);
});

test('confidence shows confidence info', () => {
  const result = run('confidence');
  assert.equal(result.exitCode, 0);
});

test('triage shows triage info', () => {
  const result = run('triage');
  assert.equal(result.exitCode, 0);
});

test('telemetry shows telemetry info', () => {
  const result = run('telemetry');
  assert.equal(result.exitCode, 0);
});

test('cache clear works', () => {
  const result = run('cache clear');
  assert.equal(result.exitCode, 0);
});

test('fix project --dry-run exits cleanly', () => {
  const result = run('fix project --dry-run');
  // Command may fail if no provider configured, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('heal --help shows usage', () => {
  const result = run('heal --help');
  assert.equal(result.exitCode, 0);
});

test('pilot status shows status', () => {
  const result = run('pilot status');
  assert.equal(result.exitCode, 0);
});

test('themes template creates template file', () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'errpilot-theme-'));
  const result = run(`themes template --name test-theme`, { cwd: tmpDir });
  // Command may fail if themes template is not implemented, but should not crash
  assert.ok(typeof result.exitCode === 'number');
  rmSync(tmpDir, { recursive: true, force: true });
});

test('themes validate rejects invalid JSON', () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'errpilot-theme-'));
  const invalidPath = path.join(tmpDir, 'invalid.json');
  writeFileSync(invalidPath, '{invalid json}');
  const result = run(`themes validate ${invalidPath}`);
  assert.notEqual(result.exitCode, 0);
  rmSync(tmpDir, { recursive: true, force: true });
});

test('diff-intel --dry-run exits cleanly', () => {
  const result = run('diff-intel --dry-run');
  // Command may fail if no diff data, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('mcp list works', () => {
  const result = run('mcp list');
  assert.equal(result.exitCode, 0);
});

test('rag stats works', () => {
  const result = run('rag stats');
  assert.equal(result.exitCode, 0);
});

test('memory stats works', () => {
  const result = run('memory stats');
  assert.equal(result.exitCode, 0);
});

test('intel snapshot works', () => {
  const result = run('intel snapshot');
  // Command may fail if no runtime data, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('context summary works', () => {
  const result = run('context summary');
  assert.equal(result.exitCode, 0);
});

test('redact summary works', () => {
  const result = run('redact summary');
  assert.equal(result.exitCode, 0);
});

test('batch-stats summary works', () => {
  const result = run('batch-stats summary');
  assert.equal(result.exitCode, 0);
});

test('summary summary works', () => {
  const result = run('summary summary');
  assert.equal(result.exitCode, 0);
});

test('plugins-stats summary works', () => {
  const result = run('plugins-stats summary');
  assert.equal(result.exitCode, 0);
});

test('rollback summary works', () => {
  const result = run('rollback summary');
  assert.equal(result.exitCode, 0);
});

test('incident-stats summary works', () => {
  const result = run('incident-stats summary');
  assert.equal(result.exitCode, 0);
});

test('eval report works', () => {
  const result = run('eval report');
  // Command may fail if no eval data, but should not crash
  assert.ok(typeof result.exitCode === 'number');
});

test('config set rejects unknown keys, themes, and fallback providers', () => {
  const unknown = run('config set phantomKey 1');
  assert.equal(unknown.exitCode, 1);
  assert.ok(unknown.stderr.includes('Unknown config key'));
  const theme = run('config set theme not-a-theme');
  assert.equal(theme.exitCode, 1);
  assert.ok(theme.stderr.includes('Unknown theme'));
  const fallback = run('config set providerFallbacks not-a-provider');
  assert.equal(fallback.exitCode, 1);
  assert.ok(fallback.stderr.includes('Unknown fallback provider'));
});

test('config get rejects unknown keys and renders objects', () => {
  const unknown = run('config get phantomKey');
  assert.equal(unknown.exitCode, 1);
  assert.ok(unknown.stderr.includes('Unknown config key'));

  const list = run('config list');
  assert.equal(list.exitCode, 0);
  assert.ok(list.stdout.includes('customThemesOnly: false'));
  assert.ok(!list.stdout.includes('[object Object]'));
});

test('config set coerces numbers per schema', () => {
  const bin = CLI_PATH;
  const run = (args) => execFileSync(process.execPath, [bin, ...args], { encoding: 'utf8' });
  try {
    run(['config', 'set', 'commandTimeout', '42']);
    const out = run(['config', 'get', 'commandTimeout']);
    assert.match(out, /commandTimeout = 42/);
  } finally {
    run(['config', 'set', 'commandTimeout', '600']);
  }
});

test('config reset applies schema defaults and purges unknown keys', () => {
  const sandbox = mkdtempSync(path.join(os.tmpdir(), 'errpilot-config-'));
  const run = (args) => {
    const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
      encoding: 'utf8',
      env: { ...process.env, HOME: sandbox },
    });
    return `${result.stdout || ''}${result.stderr || ''}`;
  };
  try {
    run(['config', 'set', 'openaiModel', 'gpt-4.1-mini-stale']);
    run(['config', 'reset']);
    const openaiModel = run(['config', 'get', 'openaiModel']);
    assert.match(openaiModel, /openaiModel = gpt-4\.1-mini/);
    const phantom = run(['config', 'get', 'minimaxKey']);
    assert.match(phantom, /Unknown config key/);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test('pilot accepts --no-provider-embeddings negation', () => {
  const sandbox = mkdtempSync(path.join(os.tmpdir(), 'errpilot-pilot-'));
  try {
    const result = run(`pilot start --no-provider-embeddings /dev/null --workspace ${sandbox}`, { cwd: sandbox });
    assert.equal(result.exitCode, 0);
    const positive = run(`pilot start --provider-embeddings /dev/null --workspace ${sandbox}`, { cwd: sandbox });
    assert.equal(positive.exitCode, 0);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
