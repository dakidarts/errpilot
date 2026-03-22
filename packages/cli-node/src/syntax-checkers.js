import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { extractLocation } from './ci.js';

const MAX_OUTPUT_BYTES = 512 * 1024;

const JS_EXTS = new Set(['.js', '.jsx', '.mjs', '.cjs']);
const TS_EXTS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const KOTLIN_EXTS = new Set(['.kt', '.kts']);
const C_EXTS = new Set(['.c', '.h']);
const CPP_EXTS = new Set(['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx']);

function stripAnsi(value = '') {
  return String(value || '').replace(/\u001b\[[0-9;]*m/g, '');
}

function normalizeSlashes(value = '') {
  return String(value || '').replace(/\\/g, '/');
}

function lineReferencesFile(line = '', filePath = '') {
  const normalized = normalizeSlashes(line);
  const target = normalizeSlashes(filePath);
  return normalized.includes(target) || normalized.includes(path.basename(target));
}

function cleanIssueMessage(raw = '') {
  const withoutPrefix = String(raw || '').replace(/^(fatal error|error|warning)\s*:?\s*/i, '').trim();
  const withCode = withoutPrefix.match(/^([A-Z]{1,4}\d{2,5})\s*:\s*(.*)$/);
  if (withCode) return { code: withCode[1], message: withCode[2].trim() };
  return { message: withoutPrefix.trim() };
}

function isSyntaxLikeIssue(message = '', code = '') {
  const details = `${code || ''} ${message || ''}`.toLowerCase();
  if (/^(ts1\d{3}|cs1\d{3}|e9|f63|f7|f82)$/i.test(String(code || ''))) return true;
  return /(?:syntax|parse|unexpected|expected|unterminated|invalid token|invalid syntax|end of file|eof|unclosed|indentation|delimiter|token)/i.test(details);
}

function dedupeIssues(issues = []) {
  const seen = new Set();
  const out = [];
  for (const issue of issues) {
    const key = `${issue.line || 1}:${issue.column || 1}:${issue.code || ''}:${issue.source || ''}:${issue.message || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
  }
  return out;
}

function parsePathBasedIssues(output = '', filePath = '', source = '') {
  const issues = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;

    let match = line.match(/\((\d+)\s*,\s*(\d+)\)\s*:\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[3]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: Number(match[2]), message: parsed.message, code: parsed.code, source });
      continue;
    }

    match = line.match(/:(\d+):(\d+):\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[3]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: Number(match[2]), message: parsed.message, code: parsed.code, source });
      continue;
    }

    match = line.match(/:(\d+):\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[2]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: 1, message: parsed.message, code: parsed.code, source });
    }
  }
  return issues;
}

function parseNodeCheckIssues(output = '', filePath = '') {
  const parsed = parsePathBasedIssues(output, filePath, 'node');
  if (parsed.length) return parsed;
  const lines = String(output || '').split(/\r?\n/);
  let lineNo = 1;
  for (const rawLine of lines) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    const match = line.match(/:(\d+)(?::(\d+))?\s*$/);
    if (match) {
      lineNo = Number(match[1]) || 1;
      break;
    }
  }
  const syntaxMatch = String(output || '').match(/SyntaxError:\s*([^\n]+)/i);
  const message = syntaxMatch ? syntaxMatch[1].trim() : 'JavaScript syntax error';
  if (!isSyntaxLikeIssue(message)) return [];
  return [{ line: lineNo, column: 1, message, source: 'node' }];
}

function parseTypeScriptIssues(output = '', filePath = '') {
  const issues = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    let match = line.match(/\((\d+),\s*(\d+)\):\s*error\s*(TS\d+):\s*(.+)$/i);
    if (!match) match = line.match(/:(\d+):(\d+)\s*-\s*error\s*(TS\d+):\s*(.+)$/i);
    if (!match) continue;
    if (!isSyntaxLikeIssue(match[4], match[3])) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: match[3],
      message: match[4].trim(),
      source: 'tsc',
    });
  }
  return issues;
}

function parseKotlinIssues(output = '', filePath = '') {
  const issues = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    const match = line.match(/\((\d+),\s*(\d+)\):\s*(.+)$/);
    if (!match) continue;
    const parsed = cleanIssueMessage(match[3]);
    if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: parsed.code,
      message: parsed.message,
      source: 'kotlinc',
    });
  }
  return issues;
}

function parsePhpIssues(output = '', source = 'php') {
  const issues = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || /No syntax errors detected/i.test(line)) continue;
    const lineMatch = line.match(/on line (\d+)/i);
    const lineNo = lineMatch ? Number(lineMatch[1]) : 1;
    const message = line
      .replace(/^PHP\s+(Parse error|Fatal error):\s*/i, '')
      .replace(/\s+in\s+.+?\s+on line \d+$/i, '')
      .trim();
    if (!isSyntaxLikeIssue(message)) continue;
    issues.push({ line: lineNo, column: 1, message: message || 'PHP syntax error', source });
  }
  return issues;
}

function parseRuffSyntaxIssues(stdout = '') {
  const trimmed = String(stdout || '').trim();
  if (!trimmed) return [];
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const issues = [];
  for (const item of parsed) {
    const row = Number(item?.location?.row);
    const column = Number(item?.location?.column);
    if (!Number.isFinite(row) || !Number.isFinite(column)) continue;
    issues.push({
      line: row,
      column,
      endLine: Number(item?.end_location?.row),
      endColumn: Number(item?.end_location?.column),
      message: String(item?.message || 'Python syntax error'),
      code: String(item?.code || ''),
      source: 'ruff',
    });
  }
  return issues;
}

function parseFlake8SyntaxIssues(stdout = '') {
  const issues = [];
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^(?:.+?:)?(\d+):(\d+):([A-Z]\d+):(.*)$/);
    if (!match) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: match[3],
      message: `${match[3]} ${String(match[4] || '').trim()}`.trim(),
      source: 'flake8',
    });
  }
  return issues;
}

function toAbsoluteFile(candidate = '', cwd = process.cwd()) {
  if (!candidate) return '';
  const value = String(candidate || '').trim().replace(/^['"]|['"]$/g, '');
  if (!value) return '';
  return path.isAbsolute(value) ? value : path.resolve(cwd, value);
}

function mapHintLanguage(value = '') {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'cpp') return 'c_cpp';
  if (raw === 'c++') return 'c_cpp';
  if (raw === 'typescriptreact') return 'typescript';
  return raw;
}

function detectLanguageFromExtension(filePath = '') {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.py') return 'python';
  if (JS_EXTS.has(ext)) return 'javascript';
  if (TS_EXTS.has(ext)) return 'typescript';
  if (ext === '.php') return 'php';
  if (ext === '.rb') return 'ruby';
  if (ext === '.go') return 'go';
  if (ext === '.rs') return 'rust';
  if (ext === '.java') return 'java';
  if (KOTLIN_EXTS.has(ext)) return 'kotlin';
  if (ext === '.dart') return 'dart';
  if (ext === '.swift') return 'swift';
  if (ext === '.cs') return 'csharp';
  if (C_EXTS.has(ext)) return 'c';
  if (CPP_EXTS.has(ext)) return 'c_cpp';
  return 'unknown';
}

function findPathCandidates(text = '') {
  const out = [];
  const patterns = [
    /File\s+"(.+?)",\s+line\s+\d+/gi,
    /(?:^|\s)([^\s:]+\.(?:py|js|jsx|mjs|cjs|ts|tsx|mts|cts|php|rb|go|rs|java|kt|kts|dart|swift|cs|c|cc|cpp|cxx|h|hpp|hh|hxx)):(\d+)(?::\d+)?/gim,
    /\(([^()]+\.(?:java|kt|kts|cs|cpp|cc|cxx|c|h|hpp|hh|hxx|js|ts|tsx|py|rb|php|go|rs|dart|swift)):(\d+)(?::\d+)?\)/gim,
    /--?>\s+([^\s]+\.(?:rs|c|cc|cpp|cxx|h|hpp|hh|hxx|go|kt|kts|swift|dart|java)):(\d+)(?::\d+)?/gim,
  ];

  for (const regex of patterns) {
    let match = regex.exec(text);
    while (match) {
      const value = String(match[1] || '').trim();
      if (value) out.push(value);
      match = regex.exec(text);
    }
  }
  return Array.from(new Set(out));
}

function resolveSyntaxTarget(errorText, { cwd = process.cwd(), languageHint = '' } = {}) {
  const location = extractLocation(errorText || '');
  const locationFile = toAbsoluteFile(location.file, cwd);
  if (locationFile && fs.existsSync(locationFile)) {
    const fromExt = detectLanguageFromExtension(locationFile);
    const mappedHint = mapHintLanguage(languageHint);
    return {
      filePath: locationFile,
      language: mappedHint || fromExt,
      location,
    };
  }

  const candidates = findPathCandidates(errorText || '');
  for (const candidate of candidates) {
    const abs = toAbsoluteFile(candidate, cwd);
    if (!abs || !fs.existsSync(abs)) continue;
    const fromExt = detectLanguageFromExtension(abs);
    const mappedHint = mapHintLanguage(languageHint);
    return {
      filePath: abs,
      language: mappedHint || fromExt,
      location,
    };
  }

  return {
    filePath: '',
    language: mapHintLanguage(languageHint) || 'unknown',
    location,
  };
}

async function runExecCommand(command, args = [], options = {}) {
  return await new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let signal = null;

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: process.env,
      stdio: 'pipe',
      shell: false,
    });

    const timeoutMs = Number(options.timeoutMs || 0);
    const timeout = timeoutMs > 0
      ? setTimeout(() => {
        timedOut = true;
        child.kill();
      }, Math.max(1000, timeoutMs))
      : null;

    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > MAX_OUTPUT_BYTES) stdout = stdout.slice(-MAX_OUTPUT_BYTES);
    });

    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > MAX_OUTPUT_BYTES) stderr = stderr.slice(-MAX_OUTPUT_BYTES);
    });

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      resolve({
        command,
        args: [...args],
        exitCode: null,
        stdout,
        stderr: `${stderr}${error?.message ? `\n${error.message}` : ''}`.trim(),
        signal: null,
        notFound: error?.code === 'ENOENT',
        timedOut: false,
      });
    });

    child.on('close', (code, closeSignal) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      signal = typeof closeSignal === 'string' ? closeSignal : null;
      resolve({
        command,
        args: [...args],
        exitCode: code,
        stdout,
        stderr,
        signal,
        notFound: false,
        timedOut,
      });
    });
  });
}

function combineToolOutput(run = {}) {
  return [run.stdout, run.stderr].filter((part) => String(part || '').trim()).join('\n');
}

async function runAvailableCommand(commands = []) {
  for (const spec of commands) {
    const run = await runExecCommand(spec.command, spec.args || [], {
      cwd: spec.cwd,
      timeoutMs: spec.timeoutMs,
    });
    if (run.notFound) continue;
    return run;
  }
  return null;
}

function buildRunSummary(run, checker, issues = []) {
  return {
    checker,
    command: run?.command || checker,
    exitCode: run?.exitCode ?? null,
    timedOut: Boolean(run?.timedOut),
    notFound: Boolean(run?.notFound),
    available: !run?.notFound,
    issueCount: Array.isArray(issues) ? issues.length : 0,
  };
}

async function checkPython(filePath, cwd) {
  const runs = [];

  const ruffRun = await runExecCommand('ruff', [
    'check',
    '--select',
    'E9,F63,F7,F82',
    '--output-format',
    'json',
    filePath,
  ], { cwd, timeoutMs: 5000 });
  runs.push(buildRunSummary(ruffRun, 'ruff'));
  if (!ruffRun.notFound && !ruffRun.timedOut) {
    const parsed = parseRuffSyntaxIssues(ruffRun.stdout);
    if (parsed !== null) {
      runs[runs.length - 1].issueCount = parsed.length;
      return { handled: true, issues: parsed, runs };
    }
  }

  const flakeRun = await runExecCommand('flake8', [
    '--select=E9,F63,F7,F82',
    '--format=%(path)s:%(row)d:%(col)d:%(code)s:%(text)s',
    filePath,
  ], { cwd, timeoutMs: 5000 });
  const flakeIssues = (!flakeRun.notFound && !flakeRun.timedOut)
    ? parseFlake8SyntaxIssues(flakeRun.stdout)
    : [];
  runs.push(buildRunSummary(flakeRun, 'flake8', flakeIssues));

  if (!flakeRun.notFound && !flakeRun.timedOut) {
    return { handled: true, issues: flakeIssues, runs };
  }

  return { handled: false, issues: [], runs };
}

async function checkJavaScript(filePath, cwd) {
  const run = await runExecCommand('node', ['--check', filePath], { cwd, timeoutMs: 5000 });
  if (run.notFound || run.timedOut) {
    return { handled: false, issues: [], runs: [buildRunSummary(run, 'node')] };
  }
  if (run.exitCode === 0) {
    return { handled: true, issues: [], runs: [buildRunSummary(run, 'node')] };
  }
  const issues = parseNodeCheckIssues(combineToolOutput(run), filePath);
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'node', issues)] };
}

async function checkTypeScript(filePath, cwd) {
  const args = [
    '--pretty',
    'false',
    '--noEmit',
    '--allowNonTsExtensions',
    '--skipLibCheck',
    '--target',
    'ESNext',
    '--module',
    'esnext',
  ];
  if (filePath.endsWith('.tsx')) args.push('--jsx', 'preserve');
  args.push(filePath);

  const run = await runAvailableCommand([
    { command: 'tsc', args, cwd, timeoutMs: 7000 },
    { command: 'npx', args: ['--no-install', 'tsc', ...args], cwd, timeoutMs: 7000 },
  ]);

  if (!run || run.timedOut) {
    return {
      handled: false,
      issues: [],
      runs: [buildRunSummary(run || { notFound: true, timedOut: false }, 'tsc')],
    };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'tsc')] };
  const issues = parseTypeScriptIssues(combineToolOutput(run), filePath);
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'tsc', issues)] };
}

async function checkPhp(filePath, cwd) {
  const run = await runExecCommand('php', ['-l', filePath], { cwd, timeoutMs: 5000 });
  if (run.notFound || run.timedOut) {
    return { handled: false, issues: [], runs: [buildRunSummary(run, 'php')] };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'php')] };
  const issues = parsePhpIssues(combineToolOutput(run), 'php');
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'php', issues)] };
}

async function checkRuby(filePath, cwd) {
  const run = await runExecCommand('ruby', ['-wc', filePath], { cwd, timeoutMs: 5000 });
  if (run.notFound || run.timedOut) {
    return { handled: false, issues: [], runs: [buildRunSummary(run, 'ruby')] };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'ruby')] };
  const issues = parsePathBasedIssues(combineToolOutput(run), filePath, 'ruby');
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'ruby', issues)] };
}

async function checkGo(filePath, cwd) {
  const compileRun = await runExecCommand('go', ['tool', 'compile', filePath], { cwd, timeoutMs: 7000 });
  const runs = [buildRunSummary(compileRun, 'go tool compile')];
  if (!compileRun.notFound && !compileRun.timedOut) {
    if (compileRun.exitCode === 0) return { handled: true, issues: [], runs };
    const issues = parsePathBasedIssues(combineToolOutput(compileRun), filePath, 'go tool compile');
    runs[0].issueCount = issues.length;
    if (issues.length) return { handled: true, issues, runs };
  }

  const fmtRun = await runExecCommand('gofmt', ['-e', filePath], { cwd, timeoutMs: 5000 });
  const fmtIssues = (!fmtRun.notFound && !fmtRun.timedOut)
    ? parsePathBasedIssues(combineToolOutput(fmtRun), filePath, 'gofmt')
    : [];
  runs.push(buildRunSummary(fmtRun, 'gofmt', fmtIssues));

  if (!fmtRun.notFound && !fmtRun.timedOut) {
    return { handled: true, issues: fmtIssues, runs };
  }

  return { handled: false, issues: [], runs };
}

async function checkRust(filePath, cwd) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-rs-'));
  try {
    const outPath = path.join(tmpDir, 'out.rmeta');
    const run = await runExecCommand('rustc', [
      '--emit=metadata',
      '--crate-type',
      'lib',
      '--error-format=short',
      filePath,
      '-o',
      outPath,
    ], { cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) {
      return { handled: false, issues: [], runs: [buildRunSummary(run, 'rustc')] };
    }
    if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'rustc')] };
    const issues = parsePathBasedIssues(combineToolOutput(run), filePath, 'rustc');
    return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'rustc', issues)] };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function checkJava(filePath, cwd) {
  const run = await runExecCommand('javac', ['-Xlint:none', filePath], { cwd, timeoutMs: 7000 });
  if (run.notFound || run.timedOut) {
    return { handled: false, issues: [], runs: [buildRunSummary(run, 'javac')] };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'javac')] };
  const issues = parsePathBasedIssues(combineToolOutput(run), filePath, 'javac');
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'javac', issues)] };
}

async function checkKotlin(filePath, cwd) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-kt-'));
  try {
    const outPath = path.join(tmpDir, 'out.jar');
    const run = await runExecCommand('kotlinc', [filePath, '-d', outPath], { cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) {
      return { handled: false, issues: [], runs: [buildRunSummary(run, 'kotlinc')] };
    }
    if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'kotlinc')] };
    const issues = parseKotlinIssues(combineToolOutput(run), filePath);
    return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'kotlinc', issues)] };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function checkDart(filePath, cwd) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-dart-'));
  try {
    const outPath = path.join(tmpDir, 'out.dill');
    const run = await runExecCommand('dart', ['compile', 'kernel', filePath, '-o', outPath], { cwd, timeoutMs: 10000 });
    if (run.notFound || run.timedOut) {
      return { handled: false, issues: [], runs: [buildRunSummary(run, 'dart')] };
    }
    if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'dart')] };
    const issues = parsePathBasedIssues(combineToolOutput(run), filePath, 'dart');
    return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'dart', issues)] };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function checkSwift(filePath, cwd) {
  const run = await runExecCommand('swiftc', ['-parse', filePath], { cwd, timeoutMs: 7000 });
  if (run.notFound || run.timedOut) {
    return { handled: false, issues: [], runs: [buildRunSummary(run, 'swiftc')] };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, 'swiftc')] };
  const issues = parsePathBasedIssues(combineToolOutput(run), filePath, 'swiftc');
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, 'swiftc', issues)] };
}

async function checkCSharp(filePath, cwd) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-cs-'));
  try {
    const outPath = path.join(tmpDir, 'out.dll');
    const run = await runAvailableCommand([
      { command: 'csc', args: ['/nologo', '/target:library', `/out:${outPath}`, filePath], cwd, timeoutMs: 7000 },
      { command: 'mcs', args: ['-nologo', '-target:library', `-out:${outPath}`, filePath], cwd, timeoutMs: 7000 },
    ]);
    if (!run || run.timedOut) {
      return {
        handled: false,
        issues: [],
        runs: [buildRunSummary(run || { notFound: true, timedOut: false }, 'csc')],
      };
    }
    if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, run.command)] };
    const issues = parsePathBasedIssues(combineToolOutput(run), filePath, run.command);
    return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, run.command, issues)] };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function checkC(filePath, cwd) {
  const args = ['-fsyntax-only'];
  if (filePath.endsWith('.h')) args.push('-x', 'c-header');
  args.push(filePath);
  const run = await runAvailableCommand([
    { command: 'clang', args, cwd, timeoutMs: 7000 },
    { command: 'gcc', args, cwd, timeoutMs: 7000 },
  ]);
  if (!run || run.timedOut) {
    return {
      handled: false,
      issues: [],
      runs: [buildRunSummary(run || { notFound: true, timedOut: false }, 'clang')],
    };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, run.command)] };
  const issues = parsePathBasedIssues(combineToolOutput(run), filePath, run.command);
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, run.command, issues)] };
}

async function checkCpp(filePath, cwd) {
  const args = ['-fsyntax-only', '-std=c++17'];
  if (/\.(hpp|hh|hxx)$/i.test(filePath) || filePath.endsWith('.h')) args.push('-x', 'c++-header');
  args.push(filePath);
  const run = await runAvailableCommand([
    { command: 'clang++', args, cwd, timeoutMs: 7000 },
    { command: 'g++', args, cwd, timeoutMs: 7000 },
  ]);
  if (!run || run.timedOut) {
    return {
      handled: false,
      issues: [],
      runs: [buildRunSummary(run || { notFound: true, timedOut: false }, 'clang++')],
    };
  }
  if (run.exitCode === 0) return { handled: true, issues: [], runs: [buildRunSummary(run, run.command)] };
  const issues = parsePathBasedIssues(combineToolOutput(run), filePath, run.command);
  return { handled: issues.length > 0, issues, runs: [buildRunSummary(run, run.command, issues)] };
}

const CHECKERS_BY_LANGUAGE = {
  python: checkPython,
  javascript: checkJavaScript,
  typescript: checkTypeScript,
  php: checkPhp,
  ruby: checkRuby,
  go: checkGo,
  rust: checkRust,
  java: checkJava,
  kotlin: checkKotlin,
  dart: checkDart,
  swift: checkSwift,
  csharp: checkCSharp,
  c: checkC,
  c_cpp: checkCpp,
};

function normalizeCheckerLabel(raw = '') {
  const value = String(raw || '').trim();
  if (!value) return '';
  const normalized = value.toLowerCase();
  if (normalized === 'php -l') return 'php';
  if (normalized === 'csharp') return 'csc';
  return value;
}

export function buildSyntaxCheckerStatusLine({ issues = [], runs = [] } = {}) {
  const byChecker = new Map();
  for (const issue of issues) {
    const checker = normalizeCheckerLabel(issue.source || '');
    if (!checker) continue;
    const current = byChecker.get(checker) || { count: 0 };
    current.count += 1;
    byChecker.set(checker, current);
  }

  if (byChecker.size > 0) {
    const stats = Array.from(byChecker.entries())
      .map(([checker, info]) => ({ checker, count: info.count }))
      .sort((a, b) => (b.count - a.count) || a.checker.localeCompare(b.checker));
    const parts = stats.slice(0, 8).map((item) => `${item.checker}${item.count > 1 ? ` (${item.count})` : ''}`);
    const suffix = stats.length > 8 ? ` +${stats.length - 8} more` : '';
    return `Syntax checkers: ${parts.join(' · ')}${suffix}`;
  }

  const cleanCheckers = runs
    .filter((item) => item.available && !item.timedOut)
    .map((item) => normalizeCheckerLabel(item.command || item.checker || ''))
    .filter(Boolean);
  if (cleanCheckers.length > 0) {
    return `Syntax checkers: ${Array.from(new Set(cleanCheckers)).join(' · ')} (clean)`;
  }

  return 'Syntax checkers: none yet.';
}

export function buildSyntaxDiagnosticsContext(diagnostics = {}, { maxIssues = 8 } = {}) {
  if (!Array.isArray(diagnostics.issues) || diagnostics.issues.length === 0) return '';
  const lines = [];
  const statusLine = diagnostics.checkerStatus || buildSyntaxCheckerStatusLine(diagnostics);
  lines.push(`ErrPilot syntax diagnostics: ${statusLine}`);
  if (diagnostics.filePath) lines.push(`Target file: ${diagnostics.filePath}`);
  lines.push('Tool findings:');
  for (const issue of diagnostics.issues.slice(0, Math.max(1, maxIssues))) {
    const code = issue.code ? ` ${issue.code}` : '';
    lines.push(`- ${issue.line || 1}:${issue.column || 1} [${issue.source || 'checker'}${code}] ${issue.message || 'syntax error'}`);
  }
  return lines.join('\n');
}

export async function collectSyntaxDiagnostics(errorText, options = {}) {
  const cwd = options.cwd || process.cwd();
  const hint = mapHintLanguage(options.languageHint || options.language || '');
  const target = resolveSyntaxTarget(String(errorText || ''), { cwd, languageHint: hint });

  if (!target.filePath) {
    return {
      handled: false,
      reason: 'no-file',
      language: target.language || hint || 'unknown',
      filePath: '',
      issues: [],
      runs: [],
      checkerStatus: 'Syntax checkers: none yet.',
    };
  }

  const language = target.language && target.language !== 'unknown'
    ? target.language
    : detectLanguageFromExtension(target.filePath);

  const checker = CHECKERS_BY_LANGUAGE[language];
  if (!checker) {
    return {
      handled: false,
      reason: 'unsupported-language',
      language,
      filePath: target.filePath,
      issues: [],
      runs: [],
      checkerStatus: 'Syntax checkers: none yet.',
    };
  }

  const result = await checker(target.filePath, cwd);
  const issues = dedupeIssues(result.issues || []);
  const runs = Array.isArray(result.runs) ? result.runs : [];
  return {
    handled: Boolean(result.handled),
    reason: result.handled ? (issues.length > 0 ? 'ok' : 'clean') : 'checker-unavailable',
    language,
    filePath: target.filePath,
    issues,
    runs,
    checkerStatus: buildSyntaxCheckerStatusLine({ issues, runs }),
  };
}

async function probeTool(command, args = ['--version'], timeoutMs = 1500) {
  const run = await runExecCommand(command, args, { timeoutMs });
  return {
    command,
    available: !run.notFound,
    timedOut: Boolean(run.timedOut),
    exitCode: run.exitCode,
  };
}

export async function probeSyntaxCheckerCommands({ timeoutMs = 1500 } = {}) {
  const groups = [
    { checker: 'ruff', candidates: [['ruff', ['--version']]] },
    { checker: 'flake8', candidates: [['flake8', ['--version']]] },
    { checker: 'node', candidates: [['node', ['--version']]] },
    { checker: 'tsc', candidates: [['tsc', ['--version']], ['npx', ['--no-install', 'tsc', '--version']]] },
    { checker: 'php', candidates: [['php', ['-v']]] },
    { checker: 'ruby', candidates: [['ruby', ['-v']]] },
    { checker: 'go tool compile', candidates: [['go', ['version']]] },
    { checker: 'gofmt', candidates: [['gofmt', ['-h']]] },
    { checker: 'rustc', candidates: [['rustc', ['--version']]] },
    { checker: 'javac', candidates: [['javac', ['-version']]] },
    { checker: 'kotlinc', candidates: [['kotlinc', ['-version']]] },
    { checker: 'dart', candidates: [['dart', ['--version']]] },
    { checker: 'swiftc', candidates: [['swiftc', '--version'.split(' ')]] },
    { checker: 'csc', candidates: [['csc', ['-help']], ['mcs', ['-help']]] },
    { checker: 'clang/gcc', candidates: [['clang', ['--version']], ['gcc', ['--version']]] },
    { checker: 'clang++/g++', candidates: [['clang++', ['--version']], ['g++', ['--version']]] },
  ];

  const results = [];
  for (const group of groups) {
    let selected = null;
    for (const candidate of group.candidates) {
      const command = candidate[0];
      const args = Array.isArray(candidate[1]) ? candidate[1] : [];
      const probe = await probeTool(command, args, timeoutMs);
      if (probe.available) {
        selected = { checker: group.checker, command, available: true, timedOut: probe.timedOut, exitCode: probe.exitCode };
        break;
      }
      selected = { checker: group.checker, command, available: false, timedOut: probe.timedOut, exitCode: probe.exitCode };
    }
    if (selected) results.push(selected);
  }

  const available = results.filter((item) => item.available).map((item) => item.command);
  const checkerStatus = available.length
    ? `Syntax checkers: ${Array.from(new Set(available)).join(' · ')}`
    : 'Syntax checkers: none yet.';

  return { checkerStatus, checkers: results };
}
