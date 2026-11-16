/**
 * Tests for prompt registry path resolution.
 */

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getPromptsDir, listPromptTemplateMeta } from '../src/prompts.js';

const originalCwd = process.cwd();
const originalEnv = process.env.ERRPILOT_PROMPTS_DIR;

afterEach(() => {
  process.chdir(originalCwd);
  if (originalEnv === undefined) {
    delete process.env.ERRPILOT_PROMPTS_DIR;
  } else {
    process.env.ERRPILOT_PROMPTS_DIR = originalEnv;
  }
});

describe('getPromptsDir', () => {
  it('honors ERRPILOT_PROMPTS_DIR above everything else', () => {
    process.env.ERRPILOT_PROMPTS_DIR = '/tmp/errpilot-custom-prompts';
    assert.equal(getPromptsDir(), '/tmp/errpilot-custom-prompts');
  });

  it('prefers a prompts directory in the current workspace', () => {
    delete process.env.ERRPILOT_PROMPTS_DIR;
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-workspace-'));
    const promptsDir = path.join(workspace, 'prompts');
    fs.mkdirSync(promptsDir);
    process.chdir(workspace);
    assert.equal(fs.realpathSync(getPromptsDir()), fs.realpathSync(promptsDir));
  });

  it('falls back to the packaged prompts instead of an empty cwd path', () => {
    delete process.env.ERRPILOT_PROMPTS_DIR;
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-empty-'));
    process.chdir(workspace);
    const resolved = getPromptsDir();
    assert.notEqual(resolved, path.join(workspace, 'prompts'));
    assert.ok(fs.existsSync(resolved));
    assert.ok(fs.statSync(resolved).isDirectory());
  });
});

describe('prompt registry', () => {
  it('loads templates from the resolved registry directory', () => {
    delete process.env.ERRPILOT_PROMPTS_DIR;
    const templates = listPromptTemplateMeta();
    assert.ok(Array.isArray(templates));
    assert.ok(templates.some((template) => template.name === 'readme'));
  });
});
