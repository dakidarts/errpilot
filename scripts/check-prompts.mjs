#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const promptsDir = path.join(repoRoot, 'prompts');
const nodePromptFile = path.join(repoRoot, 'packages/cli-node/src/prompt.js');
const pythonPromptFile = path.join(repoRoot, 'packages/cli-python/errpilot/prompt.py');

function fail(message) {
  console.error(`prompt-check: ${message}`);
  process.exit(1);
}

function parseFrontmatter(content) {
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('---')) return null;
  const end = trimmed.indexOf('\n---', 3);
  if (end === -1) return null;
  const frontmatter = trimmed.slice(3, end).trim();
  const body = trimmed.slice(end + 4).trim();
  const meta = {};
  for (const line of frontmatter.split('\n')) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    meta[m[1].toLowerCase()] = m[2].trim();
  }
  return { meta, body };
}

function extractVersion(content, key) {
  const m = content.match(new RegExp(`${key}\\s*=\\s*['"]([^'"]+)['"]`));
  return m ? m[1] : null;
}

if (!fs.existsSync(promptsDir)) fail('prompts directory not found');
const files = fs.readdirSync(promptsDir).filter((f) => f.endsWith('.md') && f.toLowerCase() !== 'readme.md');
if (files.length === 0) {
  console.log('prompt-check: no template files found; validating version parity only');
} else {
  for (const file of files) {
    const full = path.join(promptsDir, file);
    const raw = fs.readFileSync(full, 'utf8');
    const parsed = parseFrontmatter(raw);
    if (!parsed) fail(`${file}: missing YAML frontmatter`);
    if (!parsed.meta.title) fail(`${file}: missing frontmatter title`);
    if (!parsed.meta.tags) fail(`${file}: missing frontmatter tags`);
    if (!parsed.body || parsed.body.length < 20) fail(`${file}: prompt body too short`);
  }
}

const nodePrompt = fs.readFileSync(nodePromptFile, 'utf8');
const pyPrompt = fs.readFileSync(pythonPromptFile, 'utf8');
const nodePromptVersion = extractVersion(nodePrompt, 'PROMPT_VERSION');
const nodeFixVersion = extractVersion(nodePrompt, 'FIX_PROMPT_VERSION');
const pyPromptVersion = extractVersion(pyPrompt, 'PROMPT_VERSION');
const pyFixVersion = extractVersion(pyPrompt, 'FIX_PROMPT_VERSION');
if (!nodePromptVersion || !nodeFixVersion || !pyPromptVersion || !pyFixVersion) {
  fail('unable to parse prompt versions');
}
if (nodePromptVersion !== pyPromptVersion) {
  fail(`PROMPT_VERSION mismatch node=${nodePromptVersion} python=${pyPromptVersion}`);
}
if (nodeFixVersion !== pyFixVersion) {
  fail(`FIX_PROMPT_VERSION mismatch node=${nodeFixVersion} python=${pyFixVersion}`);
}

console.log(`prompt-check: ok (${files.length} templates, version=${nodePromptVersion}/${nodeFixVersion})`);
