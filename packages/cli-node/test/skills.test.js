import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectSkillSources } from '../src/skills.js';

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
