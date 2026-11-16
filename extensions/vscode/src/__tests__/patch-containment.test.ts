import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveWorkspacePath } from '../diff-utils';
import { dryRunPatch, validatePatch } from '../patch-validation';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('patch path containment', () => {
  let workspace: string;
  let outside: string;

  beforeEach(() => {
    workspace = makeTempDir('errpilot-ws-');
    outside = makeTempDir('errpilot-outside-');
    fs.writeFileSync(path.join(workspace, 'app.ts'), 'const value = 1;\n', 'utf8');
    fs.writeFileSync(path.join(outside, 'secret.ts'), 'const secret = 42;\n', 'utf8');
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });

  it('resolves relative paths inside the workspace', () => {
    const resolved = resolveWorkspacePath(workspace, 'app.ts');
    expect(resolved).toBe(fs.realpathSync(path.join(workspace, 'app.ts')));
  });

  it('allows absolute paths that stay inside the workspace', () => {
    const resolved = resolveWorkspacePath(workspace, path.join(workspace, 'app.ts'));
    expect(resolved).toBe(fs.realpathSync(path.join(workspace, 'app.ts')));
  });

  it('rejects relative traversal', () => {
    expect(resolveWorkspacePath(workspace, '../secret.ts')).toBeNull();
    expect(resolveWorkspacePath(workspace, 'nested/../../secret.ts')).toBeNull();
  });

  it('rejects absolute paths outside the workspace', () => {
    expect(resolveWorkspacePath(workspace, path.join(outside, 'secret.ts'))).toBeNull();
  });

  it('rejects symlinks that point outside the workspace', () => {
    fs.symlinkSync(path.join(outside, 'secret.ts'), path.join(workspace, 'linked.ts'));
    expect(resolveWorkspacePath(workspace, 'linked.ts')).toBeNull();
  });

  it('rejects new files whose parent escapes the workspace', () => {
    expect(resolveWorkspacePath(workspace, '../new-file.ts')).toBeNull();
  });

  it('flags traversal during patch validation', async () => {
    const diff = [
      'diff --git a/../secret.ts b/../secret.ts',
      '--- a/../secret.ts',
      '+++ b/../secret.ts',
      '@@ -1 +1 @@',
      '-const secret = 42;',
      '+const secret = 43;',
    ].join('\n');

    const dryRun = dryRunPatch(diff, workspace);
    expect(dryRun.passed).toBe(false);
    expect(dryRun.issues.join(' ')).toContain('Path escapes workspace');

    const validation = await validatePatch(diff, workspace);
    expect(validation.valid).toBe(false);
    expect(validation.issues.join(' ')).toContain('Path escapes workspace');
  });
});
