import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  validateDiffFormat,
  dryRunPatch,
  validatePatchSyntax,
  validatePatch,
  orderPatchesByDependency,
} from '../patch-validation';
import { parsePatchBlocks } from '../diff-utils';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-patch-'));
}

function patchFor(file: string, before: string, after: string): string {
  return [
    `diff --git a/${file} b/${file}`,
    `--- a/${file}`,
    `+++ b/${file}`,
    '@@ -1,2 +1,2 @@',
    ' line1',
    `-${before}`,
    `+${after}`,
  ].join('\n');
}

describe('patch validation', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempDir();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports malformed or empty diffs', () => {
    expect(validateDiffFormat('')).toContain('Diff is empty');
    expect(validateDiffFormat('just text')).toContain('Missing file header (--- or diff --git)');
    const malformed = 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ nope @@\n-a\n+b';
    expect(validateDiffFormat(malformed).join(' ')).toContain('Invalid hunk header');
  });

  it('passes a clean dry run and rejects missing files', () => {
    fs.writeFileSync(path.join(root, 'a.ts'), 'line1\nline2\n', 'utf8');
    const diff = patchFor('a.ts', 'line2', 'line2 changed');
    expect(dryRunPatch(diff, root)).toEqual({ passed: true, issues: [] });

    const missing = patchFor('missing.ts', 'line2', 'line2 changed');
    const result = dryRunPatch(missing, root);
    expect(result.passed).toBe(false);
    expect(result.issues.join(' ')).toContain('File not found: missing.ts');
  });

  it('flags unbalanced braces and conflict markers in patched code', () => {
    fs.writeFileSync(path.join(root, 'a.ts'), 'line1\nline2\n', 'utf8');
    const diff = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,2 @@',
      ' line1',
      '-line2',
      '+function broken() {',
    ].join('\n');
    const syntax = validatePatchSyntax(diff, root);
    expect(syntax.passed).toBe(false);
    expect(syntax.issues.join(' ')).toContain('Unbalanced braces');

    fs.writeFileSync(path.join(root, 'a.ts'), 'line1\nline2\n', 'utf8');
    const conflict = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,2 @@',
      ' line1',
      '-line2',
      '+<<<<<<< HEAD',
    ].join('\n');
    expect(validatePatchSyntax(conflict, root).issues.join(' ')).toContain('Merge conflict markers');
  });

  it('returns structured validation with large-file and risk warnings', async () => {
    const large = `${'x'.repeat(12000)}\nline2\n`;
    fs.writeFileSync(path.join(root, 'config.ts'), large, 'utf8');
    const diff = [
      'diff --git a/config.ts b/config.ts',
      '--- a/config.ts',
      '+++ b/config.ts',
      '@@ -1,2 +1,2 @@',
      ' xxxxxxxxxx',
      '-line2',
      '+line2 changed',
    ].join('\n');
    const result = await validatePatch(diff, root);
    expect(result.blocks).toHaveLength(1);
    expect(result.warnings.join(' ')).toContain('Large files');
    expect(result.warnings.join(' ')).toContain('High-risk files');
  });

  it('orders dependency patches and keeps original order on cycles', async () => {
    fs.writeFileSync(path.join(root, 'a.ts'), "import { b } from './b';\nexport const a = 1;\n", 'utf8');
    fs.writeFileSync(path.join(root, 'b.ts'), 'export const b = 1;\n', 'utf8');
    const diffA = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,2 @@',
      " import { b } from './b';",
      '-export const a = 1;',
      '+export const a = 2;',
    ].join('\n');
    const diffB = [
      'diff --git a/b.ts b/b.ts',
      '--- a/b.ts',
      '+++ b/b.ts',
      '@@ -1,1 +1,1 @@',
      '-export const b = 1;',
      '+export const b = 2;',
    ].join('\n');
    const blocks = parsePatchBlocks(`${diffA}\n${diffB}`, () => ({ sizeBytes: 1, language: 'typescript' }));
    const ordered = orderPatchesByDependency(blocks, root);
    expect(ordered.hasCircular).toBe(false);
    expect(ordered.ordered.map((block) => block.filePath)).toEqual(['b.ts', 'a.ts']);

    fs.writeFileSync(path.join(root, 'a.ts'), "import { b } from './b';\nexport const a = 1;\n", 'utf8');
    fs.writeFileSync(path.join(root, 'b.ts'), "import { a } from './a';\nexport const b = 1;\n", 'utf8');
    const cyclic = orderPatchesByDependency(blocks, root);
    expect(cyclic.hasCircular).toBe(true);
    expect(cyclic.warnings.join(' ')).toContain('Circular dependency');
    expect(cyclic.ordered).toEqual(blocks);
  });
});
