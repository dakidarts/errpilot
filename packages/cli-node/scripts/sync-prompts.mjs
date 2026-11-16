#!/usr/bin/env node
/**
 * Copy the repository prompt registry into the npm package before packing.
 *
 * The published package must be self-contained: `getPromptsDir()` falls back
 * to `<package>/prompts` when the current project has no `prompts/` folder.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(packageRoot, '..', '..');
const source = path.join(repoRoot, 'prompts');
const destination = path.join(packageRoot, 'prompts');

if (!existsSync(source)) {
  console.error(`sync-prompts: source directory not found: ${source}`);
  process.exit(1);
}

rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });

let copied = 0;
for (const entry of readdirSync(source, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
  cpSync(path.join(source, entry.name), path.join(destination, entry.name));
  copied += 1;
}

console.error(`sync-prompts: copied ${copied} template(s) to ${path.relative(repoRoot, destination)}`);
