import * as esbuild from 'esbuild';
import path from 'node:path';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const extensionRoot = path.resolve(process.cwd(), 'extensions', 'vscode');
const repoRoot = path.resolve(extensionRoot, '..', '..');
const outFile = path.join(extensionRoot, 'dist', 'extension.cjs');
const promptsSrc = path.join(repoRoot, 'prompts');
const promptsDest = path.join(extensionRoot, 'prompts');

function syncPrompts() {
  if (!existsSync(promptsSrc)) return;
  rmSync(promptsDest, { recursive: true, force: true });
  mkdirSync(promptsDest, { recursive: true });
  cpSync(promptsSrc, promptsDest, { recursive: true });
}

const watch = process.argv.includes('--watch');

const buildOptions = {
  entryPoints: [path.join(extensionRoot, 'src', 'extension.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: outFile,
  external: ['vscode'],
  sourcemap: true,
};

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  syncPrompts();
  console.log('ErrPilot VS Code extension: watching...');
} else {
  await esbuild.build(buildOptions);
  syncPrompts();
}
