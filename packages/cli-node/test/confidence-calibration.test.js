import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { rmSync } from 'node:fs';

import {
  recordFixOutcome,
  calibrateConfidence,
  getConfidenceObservability,
  clearConfidenceHistory,
} from '../src/confidence-calibration.js';

function withHistoryFile(name, fn) {
  const historyFile = path.join(os.tmpdir(), `errpilot-confidence-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const prev = process.env.ERRPILOT_CONFIDENCE_HISTORY_FILE;
  process.env.ERRPILOT_CONFIDENCE_HISTORY_FILE = historyFile;
  try {
    fn();
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_CONFIDENCE_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_CONFIDENCE_HISTORY_FILE;
    try {
      rmSync(historyFile, { force: true });
    } catch {
      // no-op
    }
  }
}

test('confidence observability summarizes providers and commands', () => {
  withHistoryFile('summary', () => {
    clearConfidenceHistory();
    recordFixOutcome({ language: 'python', provider: 'openai', model: 'gpt-4.1-mini', command: 'fix', success: true });
    recordFixOutcome({ language: 'python', provider: 'openai', model: 'gpt-4.1-mini', command: 'fix', success: false });
    recordFixOutcome({ language: 'javascript', provider: 'ollama', model: 'qwen2.5-coder', command: 'attach', success: true });

    const out = getConfidenceObservability({ top: 5, recent: 10 });
    assert.equal(out.summary.total, 3);
    assert.equal(out.summary.providers, 2);
    assert.equal(out.byProvider.openai.total, 2);
    assert.equal(out.byCommand.fix.total, 2);
  });
});

test('calibration increases score when recent success is high', () => {
  withHistoryFile('calibration', () => {
    clearConfidenceHistory();
    for (let i = 0; i < 5; i += 1) {
      recordFixOutcome({ language: 'python', provider: 'openai', model: 'gpt-4.1-mini', command: 'fix', success: true });
    }
    const out = calibrateConfidence(
      { score: 0.5, level: 'medium' },
      { language: 'python', provider: 'openai', model: 'gpt-4.1-mini', command: 'fix' },
    );
    assert.ok(out.score > 0.5);
    assert.match(String(out.calibration?.reason || ''), /success/i);
  });
});

