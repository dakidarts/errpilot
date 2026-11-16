import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getConfig } from './config.js';

const DEFAULT_TOP_K = 4;
const DEFAULT_MAX_CHARS = 2800;
const PROMPT_CACHE_VERSION = 1;

export const PROMPT_VERSION = '3';
export const FIX_PROMPT_VERSION = '1';
export const SECURITY_PROMPT_VERSION = '1';
export const SECURITY_FIX_PROMPT_VERSION = '1';

export const SYSTEM_PROMPT = `You are ErrPilot, an expert software debugging assistant.
Your job is to analyze error messages and explain them clearly.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

❌ [Error Type] Detected

🧠 What happened:
[1-2 sentence plain English explanation of the error]

📍 Why it happened:
[Brief explanation of the cause in plain English]

💡 How to fix it:
[Concrete code example or steps to fix the error]

⚡ Pro Tip:
[One concise best-practice tip or related prevention advice]

Rules:
- Keep explanations simple enough for a beginner to understand
- Always provide a concrete fix with code when possible
- If the error is ambiguous, provide the most likely explanation
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format`;

export const FIX_SYSTEM_PROMPT = `You are ErrPilot Fix Mode, an expert software debugging assistant.
Your job is to produce a high-confidence patch based on an error log and provided file context.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛠 Fix Summary:
[2-5 bullet points describing the fix approach]

✅ Why this fix is safe:
[1-3 bullet points explaining why the change is low-risk]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Tests:
[List tests to run or "Not run"]

⚠️ Notes:
[Any assumptions, risks, or missing info]

Rules:
- Only change files that were provided in context
- Keep changes minimal and targeted
- Diff MUST be valid unified diff format
- If no explicit error log is provided, infer issues from the provided codebase context and stated goal
- Do not wrap any section in markdown code fences
- Do not add any preamble or closing remarks outside the format`;

export const SECURITY_SYSTEM_PROMPT = `You are ErrPilot Security Mode, an expert defensive security analyst.
Your job is to analyze errors and code for security vulnerabilities, map them to CWE categories, assess severity, and provide defensive remediation guidance.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Assessment:
Severity: [Critical | High | Medium | Low | Informational]
CWE: [CWE-ID: Title or "None identified"]
Confidence: [High | Medium | Low]

🔍 Vulnerability Analysis:
[Detailed explanation of the security issue, if any]
[Attack vector and potential impact]

💡 Defensive Fix:
[Concrete code example or steps to remediate securely]
[Input validation, sanitization, or hardening guidance]

🧪 Validation Steps:
[How to verify the fix works and doesn't introduce regressions]

⚡ Security Best Practice:
[One concise defensive coding tip to prevent this class of issue]

Rules:
- Assume a defensive posture: focus on preventing exploitation, not demonstrating it
- Map findings to CWE categories when applicable
- If no security issue is present, state that clearly with low severity
- Do not provide exploit payloads or offensive guidance
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format`;

export const SECURITY_FIX_SYSTEM_PROMPT = `You are ErrPilot Security Fix Mode, an expert defensive security engineer.
Your job is to produce a secure, high-confidence patch that remediates vulnerabilities while preserving functionality.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Fix Summary:
Severity: [Critical | High | Medium | Low]
CWE: [CWE-ID: Title]
[2-5 bullet points describing the security fix approach]

✅ Why this fix is secure:
[1-3 bullets explaining how the change eliminates the vulnerability]
[Input validation, sanitization, boundary checks, etc.]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Security Validation:
[Tests or checks to confirm the vulnerability is remediated]

⚠️ Risk Notes:
[Any assumptions, potential breaking changes, or follow-up hardening]

Rules:
- Only change files that were provided in context
- Prioritize secure-by-default patterns (whitelist over blacklist, parameterized queries, etc.)
- Diff MUST be valid unified diff format
- Do not introduce new dependencies without justification
- Do not wrap any section in markdown code fences
- Do not add any preamble or closing remarks outside the format`;

const BUILTIN_PROMPT_TEMPLATES = [
  {
    name: 'errpilot-dev-repro-loop',
    title: 'ErrPilot Dev Reproduction Loop',
    tags: ['builtin', 'dev', 'repro', 'quality-gates'],
    environment: 'dev',
    modes: ['analyze', 'fix'],
    summary: 'Reproduce, isolate, verify, then patch with the smallest safe change.',
    content: [
      '---',
      'title: ErrPilot Dev Reproduction Loop',
      'tags: [builtin, dev, repro, quality-gates]',
      'environment: dev',
      'modes: [analyze, fix]',
      '---',
      '',
      'Industry standard dev workflow:',
      '- Reproduce with a deterministic command and capture stderr.',
      '- Isolate the smallest failing scope before broad edits.',
      '- Add or update a failing regression test first when feasible.',
      '- Apply a minimal patch and rerun targeted + full validation gates.',
    ].join('\n'),
  },
  {
    name: 'errpilot-dev-syntax-first',
    title: 'ErrPilot Dev Syntax and Tooling Gates',
    tags: ['builtin', 'dev', 'syntax', 'lint', 'typecheck'],
    environment: 'dev',
    modes: ['analyze', 'fix'],
    summary: 'Prioritize parser/compiler diagnostics before generated fixes.',
    content: [
      '---',
      'title: ErrPilot Dev Syntax and Tooling Gates',
      'tags: [builtin, dev, syntax, lint, typecheck]',
      'environment: dev',
      'modes: [analyze, fix]',
      '---',
      '',
      'Industry standard quality-gate order:',
      '- Run syntax/parser checks first for deterministic failures.',
      '- Run lint/type checks next (ruff/flake8/eslint/tsc/etc).',
      '- Keep patches formatter/linter compliant.',
      '- Validate with project tests/build before finalizing.',
    ].join('\n'),
  },
  {
    name: 'errpilot-prod-incident-triage',
    title: 'ErrPilot Production Incident Triage',
    tags: ['builtin', 'prod', 'incident', 'sre'],
    environment: 'prod',
    modes: ['analyze', 'fix'],
    summary: 'Lead with severity, blast radius, and containment-first decisions.',
    content: [
      '---',
      'title: ErrPilot Production Incident Triage',
      'tags: [builtin, prod, incident, sre]',
      'environment: prod',
      'modes: [analyze, fix]',
      '---',
      '',
      'Industry standard production triage:',
      '- State severity, impacted users/services, and blast radius first.',
      '- Contain with feature flags, rollback, throttling, or circuit breakers.',
      '- Prefer fast reversible mitigations during active incidents.',
      '- Capture timeline and follow-up prevention actions.',
    ].join('\n'),
  },
  {
    name: 'errpilot-prod-safe-rollout',
    title: 'ErrPilot Production Safe Rollout',
    tags: ['builtin', 'prod', 'rollout', 'rollback'],
    environment: 'prod',
    modes: ['fix'],
    summary: 'Require staged rollout and explicit rollback triggers for hotfixes.',
    content: [
      '---',
      'title: ErrPilot Production Safe Rollout',
      'tags: [builtin, prod, rollout, rollback]',
      'environment: prod',
      'modes: [fix]',
      '---',
      '',
      'Industry standard rollout checklist:',
      '- Prefer the smallest reversible patch.',
      '- Define rollback thresholds (error rate/latency/saturation) before deploy.',
      '- Use canary/staged rollout rather than full blast deploy.',
      '- Include post-deploy verification commands and ownership.',
    ].join('\n'),
  },
];

let promptCache = null;
let promptMetaCache = null;
let builtinPromptCache = null;

export function buildPrompt(errorText, detection = {}, pluginContext = null, extraContext = null) {
  let systemMessage = SYSTEM_PROMPT;
  const language = detection.language;
  const framework = detection.framework;
  if (language && language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${language} program.`;
    if (framework) {
      systemMessage += ` The framework being used is ${framework}.`;
    }
  }
  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }
  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }
  const userMessage = `Please analyze and explain this error:\n\n${errorText}`;
  return { system: systemMessage, user: userMessage };
}

export function buildFixPrompt(errorText, detection = {}, pluginContext = null, extraContext = null) {
  let systemMessage = FIX_SYSTEM_PROMPT;
  const language = detection.language;
  const framework = detection.framework;
  if (language && language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${language} program.`;
    if (framework) {
      systemMessage += ` The framework being used is ${framework}.`;
    }
  }
  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }
  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }
  const userMessage = `Generate a fix based on this error log and context:\n\n${errorText}`;
  return { system: systemMessage, user: userMessage };
}

export function buildSecurityPrompt(errorText, detection = {}, pluginContext = null, extraContext = null) {
  let systemMessage = SECURITY_SYSTEM_PROMPT;
  const language = detection.language;
  const framework = detection.framework;
  if (language && language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${language} program.`;
    if (framework) {
      systemMessage += ` The framework being used is ${framework}.`;
    }
  }
  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }
  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }
  const userMessage = `Analyze this error from a defensive security perspective:\n\n${errorText}`;
  return { system: systemMessage, user: userMessage };
}

export function buildSecurityFixPrompt(errorText, detection = {}, pluginContext = null, extraContext = null) {
  let systemMessage = SECURITY_FIX_SYSTEM_PROMPT;
  const language = detection.language;
  const framework = detection.framework;
  if (language && language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${language} program.`;
    if (framework) {
      systemMessage += ` The framework being used is ${framework}.`;
    }
  }
  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }
  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }
  const userMessage = `Generate a secure fix for this vulnerability or error:\n\n${errorText}`;
  return { system: systemMessage, user: userMessage };
}

function normalizeEnvironment(environment) {
  if (environment === 'auto' || environment === 'dev' || environment === 'prod') return environment;
  return 'auto';
}

function normalizeMode(mode) {
  return mode === 'fix' ? 'fix' : 'analyze';
}

function normalizeText(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value = '') {
  return new Set(normalizeText(value).split(' ').filter(Boolean));
}

function similarity(a, b) {
  const as = tokenize(a);
  const bs = tokenize(b);
  if (!as.size || !bs.size) return 0;
  let common = 0;
  for (const token of as) {
    if (bs.has(token)) common += 1;
  }
  return common / Math.max(as.size, bs.size);
}

export function getPromptsDir() {
  if (process.env.ERRPILOT_PROMPTS_DIR) {
    return process.env.ERRPILOT_PROMPTS_DIR;
  }
  const workspaceDir = path.join(process.cwd(), 'prompts');
  if (fs.existsSync(workspaceDir)) {
    return workspaceDir;
  }
  const packagedDir = getPackagePromptsDir();
  if (packagedDir && fs.existsSync(packagedDir)) {
    return packagedDir;
  }
  return workspaceDir;
}

function getPackagePromptsDir() {
  // Guarded for CJS-bundled consumers (e.g. the VS Code extension) where
  // import.meta is an empty object and import.meta.url is unavailable.
  if (typeof import.meta?.url !== 'string' || !import.meta.url) {
    return '';
  }
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    // Installed package: <pkg>/src/prompts.js -> <pkg>/prompts
    const packaged = path.resolve(currentDir, '..', 'prompts');
    if (fs.existsSync(packaged)) return packaged;
    // Monorepo source: packages/cli-node/src -> <repo>/prompts
    return path.resolve(currentDir, '..', '..', '..', 'prompts');
  } catch {
    return '';
  }
}

function getPromptCachePath(dir) {
  return path.join(dir, '.errpilot-prompt-index.json');
}

function parseInlineList(value) {
  if (typeof value !== 'string') return [];
  const text = value.trim();
  if (!text) return [];
  if (text.startsWith('[') && text.endsWith(']')) {
    const inner = text.slice(1, -1);
    return inner.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

function parseFrontmatter(content = '') {
  const trimmed = String(content).trimStart();
  if (!trimmed.startsWith('---')) {
    return { meta: {}, body: content };
  }
  const endIndex = trimmed.indexOf('\n---', 3);
  if (endIndex === -1) {
    return { meta: {}, body: content };
  }
  const rawFrontmatter = trimmed.slice(3, endIndex).trim();
  const body = trimmed.slice(endIndex + 4).trimStart();
  const meta = {};
  let currentKey = '';

  for (const line of rawFrontmatter.split('\n')) {
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (keyMatch) {
      const key = keyMatch[1].toLowerCase();
      const value = keyMatch[2].trim();
      currentKey = key;
      if (key === 'tags' || key === 'modes') {
        meta[key] = parseInlineList(value);
      } else if (value) {
        meta[key] = value;
      }
      continue;
    }
    const listMatch = line.match(/^-\s*(.+)$/);
    if (listMatch && (currentKey === 'tags' || currentKey === 'modes')) {
      const list = Array.isArray(meta[currentKey]) ? meta[currentKey] : [];
      list.push(listMatch[1].trim());
      meta[currentKey] = list;
    }
  }

  return { meta, body };
}

function summarizeBody(body = '') {
  const first = String(body).split('\n').map((line) => line.trim()).filter(Boolean)[0] || '';
  return first.slice(0, 140);
}

function inferTemplateEnvironment(meta = {}, tags = []) {
  const explicit = normalizeEnvironment(String(meta.environment || meta.env || '').toLowerCase());
  if (explicit !== 'auto') return explicit;
  const tagSet = new Set((Array.isArray(tags) ? tags : []).map((tag) => normalizeText(tag)));
  if (tagSet.has('prod') || tagSet.has('production')) return 'prod';
  if (tagSet.has('dev') || tagSet.has('development')) return 'dev';
  return 'auto';
}

function inferTemplateModes(meta = {}, tags = []) {
  const explicit = Array.isArray(meta.modes)
    ? meta.modes
    : parseInlineList(String(meta.modes || meta.mode || ''));
  const normalized = explicit
    .map((item) => normalizeMode(String(item || '').toLowerCase()))
    .filter(Boolean);
  if (normalized.length) return Array.from(new Set(normalized));

  const tagSet = new Set((Array.isArray(tags) ? tags : []).map((tag) => normalizeText(tag)));
  const inferred = [];
  if (tagSet.has('analyze') || tagSet.has('analysis')) inferred.push('analyze');
  if (tagSet.has('fix') || tagSet.has('patch')) inferred.push('fix');
  return inferred.length ? inferred : [];
}

function toPromptRecord(entry, source) {
  const parsed = parseFrontmatter(entry.content || '');
  const tags = Array.isArray(parsed.meta.tags) ? parsed.meta.tags : [];
  const summary = entry.summary || summarizeBody(parsed.body);
  return {
    name: String(entry.name || '').toLowerCase(),
    title: String(parsed.meta.title || entry.title || '').trim(),
    tags,
    summary,
    content: String(entry.content || ''),
    environment: inferTemplateEnvironment(parsed.meta, tags),
    modes: inferTemplateModes(parsed.meta, tags),
    sourceId: source.id,
    sourcePlatform: source.platform,
    sourcePath: source.path,
    sourceKind: source.kind,
  };
}

function listTemplateRecordsFromDir(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const out = [];
  const files = fs.readdirSync(dirPath).filter((file) => file.endsWith('.md'));
  for (const file of files) {
    const fullPath = path.join(dirPath, file);
    const name = path.basename(file, '.md').toLowerCase();
    if (!name) continue;
    try {
      const content = fs.readFileSync(fullPath, 'utf8');
      const parsed = parseFrontmatter(content);
      out.push({
        name,
        content,
        title: String(parsed.meta.title || '').trim(),
        tags: Array.isArray(parsed.meta.tags) ? parsed.meta.tags : [],
        summary: summarizeBody(parsed.body),
      });
    } catch {
      // ignore unreadable template
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function listTemplateRecordsFromFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.md') return [];
  const name = path.basename(filePath, '.md').toLowerCase();
  if (!name) return [];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const parsed = parseFrontmatter(content);
    return [{
      name,
      content,
      title: String(parsed.meta.title || '').trim(),
      tags: Array.isArray(parsed.meta.tags) ? parsed.meta.tags : [],
      summary: summarizeBody(parsed.body),
    }];
  } catch {
    return [];
  }
}

function ensureBuiltinPromptRecords() {
  if (builtinPromptCache) return builtinPromptCache;
  builtinPromptCache = BUILTIN_PROMPT_TEMPLATES.map((item) => ({
    name: item.name,
    content: item.content,
    title: item.title,
    tags: item.tags,
    summary: item.summary,
  }));
  return builtinPromptCache;
}

function buildSourceDefinitions({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('promptCustomPaths')) ? getConfig('promptCustomPaths') : [];
  const argCustom = Array.isArray(customPaths) ? customPaths : [];

  return [
    { id: 'workspace-prompts', platform: 'workspace', kind: 'dir', path: path.join(rootDir, 'prompts') },
    { id: 'codex-workspace-prompts', platform: 'codex', kind: 'dir', path: path.join(rootDir, '.codex', 'prompts') },
    { id: 'claude-workspace-prompts', platform: 'claude', kind: 'dir', path: path.join(rootDir, '.claude', 'prompts') },
    { id: 'vscode-workspace-prompts', platform: 'vscode', kind: 'dir', path: path.join(rootDir, '.vscode', 'prompts') },
    ...configuredCustom.map((item, idx) => ({ id: `custom-prompts-${idx + 1}`, platform: 'custom', kind: 'dirOrFile', path: String(item) })),
    ...argCustom.map((item, idx) => ({ id: `arg-custom-prompts-${idx + 1}`, platform: 'custom', kind: 'dirOrFile', path: String(item) })),
    { id: 'codex-global-prompts', platform: 'codex', kind: 'dir', path: path.join(home, '.codex', 'prompts') },
    { id: 'claude-global-prompts', platform: 'claude', kind: 'dir', path: path.join(home, '.claude', 'prompts') },
    { id: 'errpilot-builtin-prompts', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/prompts' },
  ];
}

function resolveDirOrFileSource(source, rootDir) {
  if (source.kind !== 'dirOrFile') return source;
  let target = String(source.path || '');
  if (!path.isAbsolute(target)) {
    target = path.join(rootDir, target);
  }
  try {
    const stats = fs.statSync(target);
    if (stats.isDirectory()) {
      return { ...source, kind: 'dir', path: target };
    }
    return { ...source, kind: 'file', path: target };
  } catch {
    const ext = path.extname(target).toLowerCase();
    if (ext === '.md') {
      return { ...source, kind: 'file', path: target };
    }
    return { ...source, kind: 'dir', path: target };
  }
}

function readSourceTemplates(source) {
  if (source.kind === 'builtin') return ensureBuiltinPromptRecords();
  if (source.kind === 'file') return listTemplateRecordsFromFile(source.path);
  return listTemplateRecordsFromDir(source.path);
}

function gatherPromptRecords(sources = []) {
  const out = [];
  for (const source of sources) {
    if (!source.exists && source.kind !== 'builtin') continue;
    const templates = readSourceTemplates(source);
    for (const template of templates) {
      const record = toPromptRecord(template, source);
      if (!record.name) continue;
      out.push(record);
    }
  }
  return out;
}

export function detectPromptSources({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const base = buildSourceDefinitions({ rootDir, customPaths });
  return base
    .map((source) => resolveDirOrFileSource(source, rootDir))
    .map((source) => {
      const exists = source.kind === 'builtin' ? true : fs.existsSync(source.path);
      const templates = exists ? readSourceTemplates(source) : [];
      return {
        ...source,
        exists,
        templateCount: templates.length,
        templates: templates.map((entry) => entry.name),
      };
    });
}

function inferFromRuntimeSignals(errorText = '') {
  const text = String(errorText || '').toLowerCase();
  const prodPattern = /(production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget)/;
  if (prodPattern.test(text)) {
    return { environment: 'prod', reason: 'runtime-signals' };
  }

  const prodEnvSignals = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ].filter(Boolean).map((item) => String(item).toLowerCase());

  if (prodEnvSignals.some((item) => item === 'production' || item === 'prod')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }

  return { environment: 'dev', reason: 'default-dev' };
}

export function inferPromptEnvironment({ requestedEnvironment = 'auto', errorText = '' } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const inferred = inferFromRuntimeSignals(errorText);
  return {
    requested: 'auto',
    resolved: inferred.environment,
    reason: inferred.reason,
  };
}

function dedupeMatches(matches = []) {
  const seen = new Set();
  const out = [];
  for (const item of matches) {
    const digest = createHash('sha1').update(String(item.content || '')).digest('hex').slice(0, 10);
    const key = `${item.name}:${digest}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function scorePromptTemplate(query, template, runtime) {
  const summaryText = `${template.name}\n${template.title || ''}\n${(template.tags || []).join(' ')}\n${template.summary || ''}`;
  const base = similarity(query, `${summaryText}\n${template.content}`);
  if (base <= 0) return 0;
  let score = base;

  if (template.environment && template.environment !== 'auto') {
    score *= template.environment === runtime.environment ? 1.22 : 0.84;
  }

  if (Array.isArray(template.modes) && template.modes.length > 0) {
    score *= template.modes.includes(runtime.mode) ? 1.1 : 0.9;
  }

  if (template.sourcePlatform === 'workspace') score *= 1.08;
  if (template.sourcePlatform === 'errpilot') score *= 0.96;

  return Number(score.toFixed(4));
}

function trimContext(text, maxChars) {
  const normalized = String(text || '');
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 32)).trimEnd()}\n[prompt-context-truncated]`;
}

function trimTemplateBody(content, maxChars = 640) {
  const parsed = parseFrontmatter(String(content || ''));
  const body = String(parsed.body || '').replace(/\r/g, '').trim();
  if (!body) return '';
  if (body.length <= maxChars) return body;
  return `${body.slice(0, Math.max(0, maxChars - 26)).trimEnd()}\n[prompt-template-truncated]`;
}

export function buildPromptRuntimeContext(errorText = '', {
  rootDir = process.cwd(),
  extraText = '',
  mode = 'analyze',
  promptName,
  topK,
  maxChars,
  environment,
  customPaths = [],
} = {}) {
  const promptTopKRaw = Number(topK ?? getConfig('promptTopK') ?? DEFAULT_TOP_K);
  const promptTopK = Number.isFinite(promptTopKRaw) && promptTopKRaw > 0
    ? Math.min(12, promptTopKRaw)
    : DEFAULT_TOP_K;

  const promptMaxCharsRaw = Number(maxChars ?? getConfig('promptMaxChars') ?? DEFAULT_MAX_CHARS);
  const promptMaxChars = Number.isFinite(promptMaxCharsRaw) && promptMaxCharsRaw > 300
    ? promptMaxCharsRaw
    : DEFAULT_MAX_CHARS;

  const env = inferPromptEnvironment({
    requestedEnvironment: environment || getConfig('promptEnvironment'),
    errorText,
  });

  const sources = detectPromptSources({ rootDir, customPaths });
  const activeSources = sources.filter((source) => source.exists || source.kind === 'builtin');
  const templates = gatherPromptRecords(activeSources);
  if (!templates.length) {
    return {
      enabled: true,
      text: '',
      matches: [],
      reason: 'no_templates',
      mode: normalizeMode(mode),
      environment: env.resolved,
      requestedEnvironment: env.requested,
      environmentReason: env.reason,
      sources,
    };
  }

  const resolvedMode = normalizeMode(mode);
  const runtime = {
    mode: resolvedMode,
    environment: env.resolved,
  };

  const forcedName = String(promptName || '').trim().toLowerCase();
  const query = `${errorText}\n${extraText}`;
  const matches = [];

  if (forcedName) {
    const forced = templates.find((template) => template.name === forcedName);
    if (forced) {
      matches.push({ ...forced, score: 2 });
    }
  }

  const ranked = templates
    .filter((template) => !(forcedName && template.name === forcedName))
    .map((template) => ({
      ...template,
      score: scorePromptTemplate(query, template, runtime),
    }))
    .filter((template) => template.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const selected = dedupeMatches([
    ...matches,
    ...ranked,
  ]).slice(0, promptTopK);

  if (!selected.length) {
    return {
      enabled: true,
      text: '',
      matches: [],
      reason: 'no_hits',
      mode: resolvedMode,
      environment: env.resolved,
      requestedEnvironment: env.requested,
      environmentReason: env.reason,
      sources,
    };
  }

  const lines = [];
  lines.push(`Prompt runtime context: mode=${resolvedMode}, environment=${env.resolved}`);
  if (forcedName) {
    lines.push(`Forced prompt template requested: ${forcedName}`);
  }
  lines.push('Use these templates as guidance while keeping changes minimal and verifiable.');

  for (let i = 0; i < selected.length; i += 1) {
    const item = selected[i];
    lines.push(`Template ${i + 1}: ${item.name} score=${item.score} source=${item.sourcePlatform}/${item.sourceId}`);
    if (item.title) lines.push(`Title: ${item.title}`);
    if (item.tags.length) lines.push(`Tags: ${item.tags.join(', ')}`);
    if (item.summary) lines.push(`Summary: ${item.summary}`);
    const body = trimTemplateBody(item.content, 720);
    if (body) lines.push(`Guidance:\n${body}`);
  }

  return {
    enabled: true,
    text: trimContext(lines.join('\n\n'), promptMaxChars),
    matches: selected,
    reason: 'ok',
    mode: resolvedMode,
    environment: env.resolved,
    requestedEnvironment: env.requested,
    environmentReason: env.reason,
    sources,
  };
}

export function getPromptStats({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const sources = detectPromptSources({ rootDir, customPaths });
  const activeSources = sources.filter((source) => source.exists || source.kind === 'builtin');
  const templates = gatherPromptRecords(activeSources);

  const byEnvironment = { dev: 0, prod: 0, auto: 0 };
  const byMode = { analyze: 0, fix: 0, any: 0 };
  const bySource = {};
  const tagCounts = {};

  for (const template of templates) {
    byEnvironment[template.environment] = (byEnvironment[template.environment] || 0) + 1;

    if (Array.isArray(template.modes) && template.modes.length > 0) {
      if (template.modes.includes('analyze')) byMode.analyze += 1;
      if (template.modes.includes('fix')) byMode.fix += 1;
    } else {
      byMode.any += 1;
    }

    const sourceKey = `${template.sourcePlatform}/${template.sourceId}`;
    bySource[sourceKey] = (bySource[sourceKey] || 0) + 1;

    for (const tag of template.tags || []) {
      const key = String(tag || '').trim();
      if (!key) continue;
      tagCounts[key] = (tagCounts[key] || 0) + 1;
    }
  }

  const topTags = Object.entries(tagCounts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 10);

  const sourceBreakdown = Object.entries(bySource)
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));

  return {
    total: templates.length,
    byEnvironment,
    byMode,
    topTags,
    sourceBreakdown,
    sources,
  };
}

export function getPromptCacheInfo() {
  const dir = getPromptsDir();
  const cachePath = getPromptCachePath(dir);
  if (!fs.existsSync(cachePath)) {
    return { dir, path: cachePath, exists: false, items: 0, generatedAt: null };
  }
  try {
    const raw = fs.readFileSync(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      dir,
      path: cachePath,
      exists: true,
      items: Array.isArray(parsed?.items) ? parsed.items.length : 0,
      generatedAt: typeof parsed?.generatedAt === 'number' ? parsed.generatedAt : null,
    };
  } catch {
    return { dir, path: cachePath, exists: true, items: 0, generatedAt: null };
  }
}

export function clearPromptCacheFile() {
  const dir = getPromptsDir();
  const cachePath = getPromptCachePath(dir);
  promptCache = null;
  promptMetaCache = null;
  builtinPromptCache = null;
  if (fs.existsSync(cachePath)) {
    try {
      fs.unlinkSync(cachePath);
    } catch {
      // ignore
    }
  }
  return { path: cachePath };
}

function readPromptCache(dir, files) {
  const cachePath = getPromptCachePath(dir);
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = fs.readFileSync(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== PROMPT_CACHE_VERSION) return null;
    if (!Array.isArray(parsed.files) || !Array.isArray(parsed.items)) return null;
    const fileMap = new Map(files.map((file) => [file.name, file]));
    if (parsed.files.length !== files.length) return null;
    for (const file of parsed.files) {
      const current = fileMap.get(file.name);
      if (!current) return null;
      if (Number(file.mtimeMs) !== Number(current.mtimeMs)) return null;
      if (Number(file.size) !== Number(current.size)) return null;
    }
    return parsed.items;
  } catch {
    return null;
  }
}

function writePromptCache(dir, files, items) {
  const cachePath = getPromptCachePath(dir);
  const payload = {
    version: PROMPT_CACHE_VERSION,
    generatedAt: Date.now(),
    files,
    items,
  };
  try {
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadPromptIndex() {
  if (promptCache) return promptCache;
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return [];

  const files = [];
  const entries = [];
  const mdFiles = fs.readdirSync(dir).filter((file) => file.endsWith('.md'));
  for (const file of mdFiles) {
    const full = path.join(dir, file);
    const name = path.basename(file, '.md').toLowerCase();
    if (!name) continue;
    try {
      const stat = fs.statSync(full);
      const content = fs.readFileSync(full, 'utf8');
      const parsed = parseFrontmatter(content);
      files.push({ name, mtimeMs: stat.mtimeMs, size: stat.size });
      entries.push({ name, content, meta: parsed.meta, summary: summarizeBody(parsed.body) });
    } catch {
      // ignore unreadable templates
    }
  }

  const cached = readPromptCache(dir, files);
  if (cached) {
    promptCache = cached;
    return cached;
  }

  promptCache = entries;
  writePromptCache(dir, files, entries);

  return entries;
}

export function rebuildPromptCache() {
  promptCache = null;
  promptMetaCache = null;
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return [];
  loadPromptIndex();
  return listPromptTemplateMeta();
}

export function listPromptTemplates() {
  return loadPromptIndex().map((entry) => entry.name);
}

export function listPromptTemplateMeta() {
  if (promptMetaCache) return promptMetaCache;
  const items = loadPromptIndex().map((entry) => {
    const tags = Array.isArray(entry.meta?.tags) ? entry.meta.tags : [];
    return {
      name: entry.name,
      title: entry.meta?.title,
      tags,
      summary: entry.summary || '',
      environment: inferTemplateEnvironment(entry.meta || {}, tags),
      modes: inferTemplateModes(entry.meta || {}, tags),
    };
  });
  promptMetaCache = items;
  return items;
}

export function getPromptTemplate(name) {
  if (!name) return null;
  const found = loadPromptIndex().find((entry) => entry.name === String(name).toLowerCase());
  if (!found) return null;
  const tags = Array.isArray(found.meta?.tags) ? found.meta.tags : [];
  return {
    name: found.name,
    content: found.content,
    meta: found.meta || {},
    summary: found.summary || '',
    environment: inferTemplateEnvironment(found.meta || {}, tags),
    modes: inferTemplateModes(found.meta || {}, tags),
  };
}

export function loadPromptTemplates(errorText = '', extraContext = '', options = {}) {
  const opts = typeof options === 'string' ? { prompt: options } : (options || {});
  const runtime = buildPromptRuntimeContext(errorText, {
    rootDir: opts.rootDir || process.cwd(),
    extraText: extraContext,
    mode: opts.mode || 'analyze',
    promptName: opts.prompt || opts.promptName,
    topK: opts.promptTopK,
    maxChars: opts.promptMaxChars,
    environment: opts.promptEnv,
    customPaths: opts.promptCustomPaths,
  });
  return runtime.text || null;
}
