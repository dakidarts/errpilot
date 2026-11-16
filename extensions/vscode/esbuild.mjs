import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';

const extensionRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(extensionRoot, '..', '..');
const outFile = path.join(extensionRoot, 'dist', 'extension.cjs');
const webviewOutFile = path.join(extensionRoot, 'media', 'webview.js');
const webviewCss = path.join(extensionRoot, 'media', 'webview.css');
const promptsSrc = path.join(repoRoot, 'prompts');
const promptsDest = path.join(extensionRoot, 'prompts');
const webviewCssSrc = path.join(extensionRoot, 'webview', 'src', 'styles.css');

function syncPrompts() {
  if (!existsSync(promptsSrc)) return;
  rmSync(promptsDest, { recursive: true, force: true });
  mkdirSync(promptsDest, { recursive: true });
  // Copy templates only; the runtime cache is generated locally and must not
  // make CI/local VSIX contents diverge.
  cpSync(promptsSrc, promptsDest, {
    recursive: true,
    filter: (source) => statSync(source).isDirectory() || source.endsWith('.md'),
  });
}

function syncWebviewCss() {
  if (!existsSync(webviewCssSrc)) return;
  mkdirSync(path.dirname(webviewCss), { recursive: true });
  cpSync(webviewCssSrc, webviewCss);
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
  minify: !watch,
  // The extension sets ERRPILOT_PROMPTS_DIR at activation, so the CLI's
  // ESM-only packaged-prompt fallback is unnecessary in the CJS bundle.
  define: { 'import.meta.url': 'undefined' },
};

const webviewOptions = {
  entryPoints: [path.join(extensionRoot, 'webview', 'src', 'index.tsx')],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
  outfile: webviewOutFile,
  sourcemap: true,
  minify: !watch,
};

async function main() {
  try {
    if (watch) {
      const ctx = await esbuild.context(buildOptions);
      const webviewCtx = await esbuild.context(webviewOptions);
      await ctx.watch();
      await webviewCtx.watch();
      syncPrompts();
      syncWebviewCss();
      console.log('ErrPilot VS Code extension: watching...');
    } else {
      await esbuild.build(buildOptions);
      await esbuild.build(webviewOptions);
      syncPrompts();
      syncWebviewCss();
      console.log('ErrPilot VS Code extension: build complete.');
    }
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

await main();
