#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const repoRoot = process.cwd();
const docsDir = path.join(repoRoot, 'docs', 'commands');
const cliPath = path.join(repoRoot, 'packages', 'cli-node', 'bin', 'errpilot.js');

function fail(message) {
  console.error(`docs-sync: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(docsDir)) fail('docs/commands directory not found');
const docsCommands = fs.readdirSync(docsDir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => path.basename(f, '.md'))
  .sort();
const virtualDocsCommands = new Set(['analyze', 'diagnose']);

const result = spawnSync('node', [cliPath, '--help'], { encoding: 'utf8' });
if (result.status !== 0) fail(`unable to run CLI help: ${result.stderr || result.stdout}`);
const help = result.stdout || '';
const commandSection = help.split('\nCommands:\n')[1] || '';
const cliCommands = new Set();
for (const line of commandSection.split('\n')) {
  const m = line.match(/^\s{2}([a-z][a-z0-9-]*)\b.*\s{2,}.+$/i);
  if (m) cliCommands.add(m[1]);
}

for (const cmd of docsCommands) {
  if (virtualDocsCommands.has(cmd)) continue;
  const pattern = new RegExp(`\\n\\s*${cmd}\\b`, 'm');
  if (!pattern.test(help)) {
    fail(`docs command "${cmd}" is missing from CLI help output`);
  }
}

for (const cmd of cliCommands) {
  if (!docsCommands.includes(cmd)) {
    fail(`CLI command "${cmd}" is missing docs/commands/${cmd}.md`);
  }
}

console.log(`docs-sync: ok (${docsCommands.length} command docs in sync)`);
