/**
 * Tests for language plugins.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import { analyzePython } from '../src/plugins/python.js';
import { analyzeJavaScript } from '../src/plugins/javascript.js';
import { analyzeRust } from '../src/plugins/rust.js';
import { analyzeGo } from '../src/plugins/go.js';
import {
  getPlugin,
  runPlugin,
  listPlugins,
  getPluginObservability,
  clearPluginHistory,
} from '../src/plugins/index.js';

async function withHistoryFile(name, fn) {
  const historyFile = path.join(
    os.tmpdir(),
    `errpilot-plugins-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  const prev = process.env.ERRPILOT_PLUGINS_HISTORY_FILE;
  process.env.ERRPILOT_PLUGINS_HISTORY_FILE = historyFile;
  try {
    await fn(historyFile);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_PLUGINS_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_PLUGINS_HISTORY_FILE;
    try {
      rmSync(historyFile, { force: true });
    } catch {
      // no-op
    }
  }
}

// ─── Python Plugin ───────────────────────────────────────

describe('Python plugin', () => {
  it('should analyze TypeError', () => {
    const error = `TypeError: unsupported operand type(s) for +: 'int' and 'str'`;
    const result = analyzePython(error);
    assert.ok(result);
    assert.ok(result.includes('TypeError'));
    assert.ok(result.includes('type mismatch'));
  });

  it('should extract traceback file/line info', () => {
    const error = `Traceback (most recent call last):
  File "app.py", line 42, in main
    result = count + name
TypeError: unsupported operand type(s)`;

    const result = analyzePython(error);
    assert.ok(result);
    assert.ok(result.includes('app.py'));
    assert.ok(result.includes('42'));
  });

  it('should analyze ImportError', () => {
    const error = `ImportError: No module named 'pandas'`;
    const result = analyzePython(error);
    assert.ok(result);
    assert.ok(result.includes('ImportError'));
  });

  it('should return null for non-Python errors', () => {
    const error = `Something random happened`;
    const result = analyzePython(error);
    assert.equal(result, null);
  });
});

// ─── JavaScript Plugin ──────────────────────────────────

describe('JavaScript plugin', () => {
  it('should analyze TypeError', () => {
    const error = `TypeError: Cannot read properties of undefined (reading 'map')
    at Object.<anonymous> (/app/index.js:15:20)`;

    const result = analyzeJavaScript(error);
    assert.ok(result);
    assert.ok(result.includes('TypeError'));
  });

  it('should detect Node.js MODULE_NOT_FOUND', () => {
    const error = `Error: Cannot find module 'express'
    MODULE_NOT_FOUND`;

    const result = analyzeJavaScript(error);
    assert.ok(result);
    assert.ok(result.includes('MODULE_NOT_FOUND'));
  });

  it('should extract stack trace locations', () => {
    const error = `TypeError: x is not a function
    at myFunc (/app/utils.js:10:5:)
    at Object.<anonymous> (/app/server.js:25:10)`;

    const result = analyzeJavaScript(error);
    assert.ok(result);
  });
});

// ─── Rust Plugin ─────────────────────────────────────────

describe('Rust plugin', () => {
  it('should analyze borrow checker errors', () => {
    const error = `error[E0502]: cannot borrow \`x\` as mutable because it is also borrowed as immutable
  --> src/main.rs:4:5`;

    const result = analyzeRust(error);
    assert.ok(result);
    assert.ok(result.includes('E0502'));
    assert.ok(result.includes('Borrow checker'));
  });

  it('should analyze lifetime errors', () => {
    const error = `error: missing lifetime specifier
  --> src/lib.rs:5:20`;

    const result = analyzeRust(error);
    assert.ok(result);
    assert.ok(result.includes('lifetime'));
  });

  it('should include error code links', () => {
    const error = `error[E0308]: mismatched types
  --> src/main.rs:10:5`;

    const result = analyzeRust(error);
    assert.ok(result);
    assert.ok(result.includes('https://doc.rust-lang.org/error_codes/E0308'));
  });
});

// ─── Go Plugin ───────────────────────────────────────────

describe('Go plugin', () => {
  it('should analyze panics', () => {
    const error = `panic: runtime error: index out of range [5] with length 3

goroutine 1 [running]:
main.main()
        /app/main.go:15 +0x68`;

    const result = analyzeGo(error);
    assert.ok(result);
    assert.ok(result.includes('panic'));
  });

  it('should analyze nil pointer dereference', () => {
    const error = `panic: runtime error: invalid memory address or nil pointer dereference
[signal SIGSEGV: segmentation violation]

goroutine 1 [running]:
main.main()
        /app/main.go:10 +0x44`;

    const result = analyzeGo(error);
    assert.ok(result);
    assert.ok(result.includes('nil'));
  });

  it('should analyze compile errors', () => {
    const error = `./main.go:10:2: undefined: fmt.Printlm
./main.go:12:5: declared but not used: x`;

    const result = analyzeGo(error);
    assert.ok(result);
    assert.ok(result.includes('Compile error'));
  });
});

// ─── Plugin Loader ───────────────────────────────────────

describe('Plugin loader', () => {
  it('should find a plugin by language', () => {
    const plugin = getPlugin('python');
    assert.ok(plugin);
    assert.equal(plugin.meta.language, 'python');
  });

  it('should map typescript to javascript plugin', () => {
    const plugin = getPlugin('typescript');
    assert.ok(plugin);
    assert.equal(plugin.meta.language, 'javascript');
  });

  it('should return null for unknown language', () => {
    const plugin = getPlugin('cobol');
    assert.equal(plugin, null);
  });

  it('should run a plugin and return context', () => {
    const result = runPlugin('python', 'TypeError: something broke');
    assert.ok(result);
    assert.ok(result.includes('TypeError'));
  });

  it('should return null when running plugin for unknown language', () => {
    const result = runPlugin('cobol', 'ABEND 0C7');
    assert.equal(result, null);
  });

  it('should list all plugins', () => {
    const plugins = listPlugins();
    assert.ok(plugins.length >= 4);
    const languages = plugins.map(p => p.language);
    assert.ok(languages.includes('python'));
    assert.ok(languages.includes('javascript'));
    assert.ok(languages.includes('rust'));
    assert.ok(languages.includes('go'));
  });

  it('should record plugin observability history and clear', async () => {
    await withHistoryFile('observability', async () => {
      clearPluginHistory();
      const result = runPlugin('python', 'TypeError: unsupported operand type(s)', {
        command: 'analyze',
        mode: 'analyze',
        source: 'test-node',
        record: true,
      });
      assert.ok(result);
      runPlugin('cobol', 'ABEND 0C7', {
        command: 'analyze',
        mode: 'analyze',
        source: 'test-node',
        record: true,
      });
      runPlugin('typescript', 'TypeError: undefined is not a function', {
        command: 'analyze',
        mode: 'analyze',
        source: 'test-node',
        record: true,
      });
      const payload = getPluginObservability({ top: 3, recent: 3, source: 'test-node' });
      assert.equal(payload.summary.total, 3);
      assert.equal(payload.summary.matched, 2);
      assert.equal(payload.summary.unmatched, 1);
      assert.ok(Array.isArray(payload.topLanguages));
      assert.ok(Array.isArray(payload.recent));
      const resolved = getPluginObservability({ source: 'test-node', language: 'javascript' });
      assert.equal(resolved.summary.total, 1);
      assert.equal(resolved.summary.matched, 1);
      clearPluginHistory();
      const empty = getPluginObservability({ source: 'test-node' });
      assert.equal(empty.summary.total, 0);
    });
  });
});
