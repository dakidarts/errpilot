import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectSkillSources, buildSkillsContext, inferSkillsEnvironment } from '../src/skills.js';

test('detectSkillSources discovers custom skill directory', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-skills-'));
  const skillDir = path.join(root, 'my-skill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(path.join(skillDir, 'SKILL.md'), '# sample');

  const sources = detectSkillSources({ workspaceRoot: root, customPaths: [root] });
  const custom = sources.find((s) => s.id.startsWith('arg-custom-'));
  assert.ok(custom);
  assert.equal(custom.exists, true);
  assert.equal(custom.skillCount, 1);
});

test('detectSkillSources always includes errpilot builtins', () => {
  const sources = detectSkillSources({ workspaceRoot: process.cwd() });
  const builtin = sources.find((source) => source.id === 'errpilot-builtin');
  assert.ok(builtin);
  assert.equal(builtin.exists, true);
  assert.ok(builtin.skillCount > 0);
});

test('inferSkillsEnvironment honors explicit environment', () => {
  const env = inferSkillsEnvironment({ requestedEnvironment: 'prod', errorText: 'SyntaxError' });
  assert.equal(env.resolved, 'prod');
  assert.equal(env.reason, 'explicit');
});

test('buildSkillsContext selects production skills for incident text', () => {
  const ctx = buildSkillsContext({
    workspaceRoot: process.cwd(),
    enabled: true,
    mode: 'fix',
    environment: 'auto',
    errorText: 'SEV1 incident with customer impact, increased 5xx, and rollback needed.',
  });
  assert.equal(ctx.enabled, true);
  assert.equal(ctx.environment, 'prod');
  assert.ok(Array.isArray(ctx.selectedSkills));
  assert.ok(ctx.selectedSkills.length > 0);
  assert.ok(ctx.text.includes('environment=prod'));
});
