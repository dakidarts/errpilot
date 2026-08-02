#!/usr/bin/env node
/**
 * Sync repo-root plugin/prompt stores into the Python package data dir so
 * `pip install .` ships them inside the wheel. Run in CI and before releases.
 */
import { cpSync, existsSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const src = {
  plugins: path.join(root, 'plugins'),
  prompts: path.join(root, 'prompts'),
};
const destBase = path.join(root, 'packages', 'cli-python', 'errpilot', 'data');

for (const [name, from] of Object.entries(src)) {
  const to = path.join(destBase, name);
  if (!existsSync(from)) {
    console.error(`sync-python-data: source missing: ${from}`);
    process.exit(1);
  }
  mkdirSync(to, { recursive: true });
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  const count = readdirSync(to).length;
  console.log(`synced ${from} -> ${to} (${count} entries)`);
}
