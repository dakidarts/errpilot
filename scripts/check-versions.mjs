#!/usr/bin/env node
/**
 * Verify release version parity across every publishable artifact.
 *
 * - npm CLI, PyPI package, and VS Code extension must share one version
 * - the extension version must match the newest CHANGELOG entry
 * - workspace lock entries must match their manifests
 * - an optional `--tag vX.Y.Z` must match the compiled-in versions
 */
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const failures = [];

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relative), 'utf8'));
}

function fail(message) {
  failures.push(message);
}

function parsePythonVersion(relative) {
  const text = fs.readFileSync(path.join(repoRoot, relative), 'utf8');
  const match = text.match(/^version\s*=\s*["']([^"']+)["']/m);
  return match ? match[1] : '';
}

function parseDunderVersion(relative) {
  const text = fs.readFileSync(path.join(repoRoot, relative), 'utf8');
  const match = text.match(/__version__\s*=\s*["']([^"']+)["']/);
  return match ? match[1] : '';
}

function parseChangelogVersion(relative) {
  const text = fs.readFileSync(path.join(repoRoot, relative), 'utf8');
  const match = text.match(/^##\s+v?(\d+\.\d+\.\d+)\b/m);
  return match ? match[1] : '';
}

const cli = readJson('packages/cli-node/package.json');
const extension = readJson('extensions/vscode/package.json');
const rootLock = readJson('package-lock.json');

const pyprojectVersion = parsePythonVersion('packages/cli-python/pyproject.toml');
const dunderVersion = parseDunderVersion('packages/cli-python/errpilot/__init__.py');
const changelogVersion = parseChangelogVersion('extensions/vscode/CHANGELOG.md');

const cliVersion = cli.version;
if (!cliVersion) fail('packages/cli-node/package.json has no version');
if (pyprojectVersion !== cliVersion) {
  fail(`PyPI version ${pyprojectVersion || '(missing)'} != npm version ${cliVersion}`);
}
if (dunderVersion !== cliVersion) {
  fail(`errpilot.__version__ ${dunderVersion || '(missing)'} != npm version ${cliVersion}`);
}
if (extension.version !== cliVersion) {
  fail(`VS Code extension version ${extension.version} != npm version ${cliVersion}`);
}
if (changelogVersion !== extension.version) {
  fail(`VS Code CHANGELOG ${changelogVersion || '(missing)'} != extension version ${extension.version}`);
}

const workspaceManifests = {
  'packages/cli-node': cli,
  'extensions/vscode': extension,
};
for (const [workspace, manifest] of Object.entries(workspaceManifests)) {
  const locked = rootLock.packages?.[workspace];
  if (!locked) {
    fail(`package-lock.json is missing workspace ${workspace}`);
    continue;
  }
  if (locked.version !== manifest.version) {
    fail(`package-lock.json ${workspace} version ${locked.version} != manifest ${manifest.version}`);
  }
  if (locked.name && locked.name !== manifest.name) {
    fail(`package-lock.json ${workspace} name ${locked.name} != manifest ${manifest.name}`);
  }
}

const tagIndex = process.argv.indexOf('--tag');
if (tagIndex >= 0) {
  const rawTag = String(process.argv[tagIndex + 1] || '').trim();
  const tagVersion = rawTag.replace(/^v/, '');
  if (!tagVersion) {
    fail('--tag requires a value such as v1.0.0');
  } else if (tagVersion !== cliVersion) {
    fail(`release tag ${rawTag} does not match package version ${cliVersion}`);
  }
}

if (failures.length > 0) {
  console.error('version-check: FAILED');
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}

console.log(`version-check: ok (npm/pypi/vscode=${cliVersion})`);
