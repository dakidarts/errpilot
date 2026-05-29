import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig } from './config.js';

const DEFAULT_MAX_SELECTED = 4;
const DEFAULT_CONTEXT_MAX_CHARS = 5200;

const BUILTIN_SKILLS = [
  {
    id: 'errpilot-dev-repro-loop',
    name: 'ErrPilot Dev Reproduction Loop',
    environment: 'dev',
    modes: ['analyze', 'fix'],
    keywords: ['traceback', 'stack trace', 'syntax', 'failing test', 'reproduce', 'regression', 'compile', 'build'],
    summary: 'Use a deterministic reproduce -> isolate -> verify loop before changing code.',
    content: [
      'Industry standard dev flow:',
      '- Reproduce the failure with a single deterministic command and capture exact stderr.',
      '- Isolate the smallest failing unit (function/module/test) before broad refactors.',
      '- Add or update a failing regression test first when possible.',
      '- Apply a minimal patch, then rerun targeted tests followed by full validation.',
      '- Document root cause and why the patch is the narrowest safe change.',
    ].join('\n'),
  },
  {
    id: 'errpilot-dev-static-quality-gates',
    name: 'ErrPilot Dev Static Quality Gates',
    environment: 'dev',
    modes: ['analyze', 'fix'],
    keywords: ['syntax', 'lint', 'type', 'flake8', 'ruff', 'eslint', 'tsc', 'mypy', 'compile', 'check'],
    summary: 'Use established linters/typecheckers before relying on generated fixes.',
    content: [
      'Industry standard quality-gate order:',
      '- Run parser/syntax checkers first (fast fail).',
      '- Run linter/typechecker for semantic issues.',
      '- Run language test suite and project build after changes.',
      '- Prefer tool-native diagnostics over custom parsers when available.',
      '- Keep fixes compliant with formatter/linter conventions.',
    ].join('\n'),
  },
  {
    id: 'errpilot-dev-dependency-discipline',
    name: 'ErrPilot Dev Dependency Discipline',
    environment: 'dev',
    modes: ['analyze', 'fix'],
    keywords: ['module not found', 'import', 'package', 'version', 'lockfile', 'dependency', 'transitive'],
    summary: 'Treat dependency faults as versioning and reproducibility problems first.',
    content: [
      'Industry standard dependency response:',
      '- Confirm lockfile integrity and package manager consistency.',
      '- Pin or constrain problematic versions; avoid broad upgrades in hot fixes.',
      '- Validate dependency changes with reproducible install + clean build.',
      '- Capture remediation in changelog/release note for team visibility.',
    ].join('\n'),
  },
  {
    id: 'errpilot-prod-incident-triage',
    name: 'ErrPilot Prod Incident Triage',
    environment: 'prod',
    modes: ['analyze', 'fix'],
    keywords: ['incident', 'outage', 'sev', 'pagerduty', 'on-call', 'customer impact', '5xx', 'latency', 'timeout'],
    summary: 'Follow SRE-style severity triage and blast-radius containment.',
    content: [
      'Industry standard production triage:',
      '- State severity, customer impact, and affected services first.',
      '- Contain blast radius before optimization (rate limit, feature flag, circuit breaker).',
      '- Prioritize fast mitigation over perfect long-term refactor during active incidents.',
      '- Keep clear timeline notes (detection, mitigation, recovery, follow-up).',
    ].join('\n'),
  },
  {
    id: 'errpilot-prod-safe-rollout',
    name: 'ErrPilot Prod Safe Rollout and Rollback',
    environment: 'prod',
    modes: ['fix'],
    keywords: ['rollback', 'canary', 'deploy', 'release', 'hotfix', 'feature flag', 'blue green'],
    summary: 'Generate fixes with explicit rollback and guarded rollout strategy.',
    content: [
      'Industry standard rollout policy:',
      '- Prefer smallest reversible patch and protect behind feature flags when possible.',
      '- Define rollback trigger signals (error rate, latency, saturation) before deploy.',
      '- Use staged rollout (canary or partial traffic) rather than full blast deploy.',
      '- Include post-deploy verification commands and ownership handoff.',
    ].join('\n'),
  },
  {
    id: 'errpilot-prod-observability-standards',
    name: 'ErrPilot Prod Observability Standards',
    environment: 'prod',
    modes: ['analyze', 'fix'],
    keywords: ['slo', 'sla', 'error budget', 'latency', 'throughput', 'saturation', 'golden signals', 'metrics', 'logs', 'trace'],
    summary: 'Use golden signals and SLO-aware diagnostics for production decisions.',
    content: [
      'Industry standard observability checklist:',
      '- Correlate logs, metrics, and traces for the same incident window.',
      '- Track golden signals: latency, traffic, errors, saturation.',
      '- Avoid fixes that hide symptoms without improving SLO outcomes.',
      '- Record what to alert on next time to prevent delayed detection.',
    ].join('\n'),
  },
];

function normalizeEnvironment(environment) {
  if (environment === 'dev' || environment === 'prod' || environment === 'auto') return environment;
  return 'auto';
}

function buildSourceDefinitions({ workspaceRoot = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('skillsCustomPaths')) ? getConfig('skillsCustomPaths') : [];
  const argCustom = Array.isArray(customPaths) ? customPaths : [];

  return [
    { id: 'errpilot-builtin', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/skills' },
    { id: 'codex-global', platform: 'codex', kind: 'dir', path: path.join(home, '.codex', 'skills') },
    { id: 'claude-global', platform: 'claude', kind: 'dir', path: path.join(home, '.claude', 'skills') },
    { id: 'codex-workspace', platform: 'codex', kind: 'dir', path: path.join(workspaceRoot, '.codex', 'skills') },
    { id: 'claude-workspace', platform: 'claude', kind: 'dir', path: path.join(workspaceRoot, '.claude', 'skills') },
    { id: 'vscode-workspace', platform: 'vscode', kind: 'json', path: path.join(workspaceRoot, '.vscode', 'skills.json') },
    ...configuredCustom.map((entry, index) => ({ id: `custom-${index + 1}`, platform: 'custom', kind: 'dir', path: String(entry) })),
    ...argCustom.map((entry, index) => ({ id: `arg-custom-${index + 1}`, platform: 'custom', kind: 'dir', path: String(entry) })),
  ];
}

function normalizeLine(line) {
  return String(line || '').replace(/\s+/g, ' ').trim();
}

function stripFrontmatter(markdown) {
  const text = String(markdown || '');
  if (!text.startsWith('---\n')) return text;
  const closing = text.indexOf('\n---\n', 4);
  if (closing === -1) return text;
  return text.slice(closing + 5);
}

function summarizeSkillMarkdown(markdown, maxChars = 900) {
  const text = stripFrontmatter(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\r/g, '');
  const lines = text
    .split('\n')
    .map((line) => normalizeLine(line.replace(/^[-*]\s+/, '').replace(/^#{1,6}\s+/, '')))
    .filter(Boolean);

  if (!lines.length) return '';
  const selected = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > maxChars) break;
    selected.push(line);
    size += line.length + 1;
    if (selected.length >= 8) break;
  }
  return selected.join('\n');
}

function listSkillRecordsFromDir(dirPath) {
  if (!existsSync(dirPath)) return [];
  let dirEntries;
  try {
    dirEntries = readdirSync(dirPath);
  } catch {
    return [];
  }
  const records = [];
  for (const item of dirEntries) {
    const fullPath = path.join(dirPath, item);
    try {
      if (!statSync(fullPath).isDirectory()) continue;
      const skillFile = path.join(fullPath, 'SKILL.md');
      if (!existsSync(skillFile)) continue;
      const markdown = readFileSync(skillFile, 'utf8');
      records.push({
        name: item,
        location: skillFile,
        summary: summarizeSkillMarkdown(markdown),
      });
    } catch {
      // Ignore unreadable skill folders.
    }
  }
  return records.sort((a, b) => a.name.localeCompare(b.name));
}

function resolveSkillJsonPath(baseFilePath, maybePath) {
  if (typeof maybePath !== 'string' || !maybePath.trim()) return null;
  const normalized = maybePath.trim();
  return path.isAbsolute(normalized)
    ? normalized
    : path.resolve(path.dirname(baseFilePath), normalized);
}

function listSkillRecordsFromJson(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    const payload = JSON.parse(readFileSync(filePath, 'utf8'));
    const rawSkills = Array.isArray(payload?.skills) ? payload.skills : [];
    const records = [];

    for (const item of rawSkills) {
      if (typeof item === 'string' && item.trim()) {
        records.push({ name: item.trim(), location: filePath, summary: '' });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const fallbackName = typeof item.path === 'string'
        ? path.basename(String(item.path).replace(/[\\/]+$/g, ''), path.extname(String(item.path)))
        : '';
      const name = [item.name, item.id, item.title, fallbackName]
        .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
        .find(Boolean);
      if (!name) continue;

      let summary = typeof item.summary === 'string' ? item.summary.trim() : '';
      if (!summary && typeof item.description === 'string') summary = item.description.trim();
      if (!summary && typeof item.content === 'string') summary = summarizeSkillMarkdown(item.content);

      const skillPath = resolveSkillJsonPath(filePath, item.path);
      if (!summary && skillPath && existsSync(skillPath)) {
        try {
          summary = summarizeSkillMarkdown(readFileSync(skillPath, 'utf8'));
        } catch {
          // Ignore unreadable external references.
        }
      }

      records.push({
        name,
        location: skillPath || filePath,
        summary,
      });
    }

    return records.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function listBuiltinSkillRecords() {
  return BUILTIN_SKILLS.map((skill) => ({
    name: skill.name,
    location: skill.id,
    summary: skill.summary,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function readSourceRecords(source) {
  if (source.kind === 'builtin') return listBuiltinSkillRecords();
  if (source.kind === 'json') return listSkillRecordsFromJson(source.path);
  return listSkillRecordsFromDir(source.path);
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function inferFromRuntimeSignals(errorText) {
  const text = String(errorText || '').toLowerCase();
  const prodTextSignals = /(production|outage|incident|pagerduty|on-?call|sev\d|customer impact|error budget|rollback|5xx|latency|degraded|slo)/;
  if (prodTextSignals.test(text)) {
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
  ].filter(Boolean).map((entry) => String(entry).toLowerCase());

  if (prodEnvSignals.some((entry) => entry === 'production' || entry === 'prod')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }

  return { environment: 'dev', reason: 'default-dev' };
}

export function inferSkillsEnvironment({ requestedEnvironment = 'auto', errorText = '' } = {}) {
  const requested = normalizeEnvironment(typeof requestedEnvironment === 'string' ? requestedEnvironment : 'auto');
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

function scoreBuiltinSkill(skill, runtime) {
  let score = 0;
  if (skill.environment === runtime.environment) score += 12;
  if (skill.modes.includes(runtime.mode)) score += 8;

  const haystack = runtime.tokens;
  for (const keyword of skill.keywords) {
    const fragments = tokenize(keyword);
    if (!fragments.length) continue;
    const matched = fragments.every((fragment) => haystack.has(fragment));
    if (matched) score += 4;
  }

  return score;
}

function scoreExternalSkill(record, runtime) {
  const fields = `${record.name || ''} ${record.summary || ''}`;
  const tokens = tokenize(fields);
  if (!tokens.length) return 0;

  let score = 0;
  for (const token of tokens) {
    if (runtime.tokens.has(token)) score += 1;
  }

  if (/prod|incident|sre|oncall|rollback|deploy/.test(fields.toLowerCase()) && runtime.environment === 'prod') {
    score += 3;
  }
  if (/dev|lint|test|syntax|build|compile|type/.test(fields.toLowerCase()) && runtime.environment === 'dev') {
    score += 3;
  }
  if (runtime.mode === 'fix' && /fix|patch|rollback|deploy|safe/.test(fields.toLowerCase())) {
    score += 2;
  }

  return score;
}

function selectSkills({ mode, environment, errorText, sources, maxSelected }) {
  const runtime = {
    mode: mode === 'fix' ? 'fix' : 'analyze',
    environment: environment === 'prod' ? 'prod' : 'dev',
    tokens: new Set(tokenize(errorText)),
  };

  const scoredBuiltins = BUILTIN_SKILLS
    .map((skill) => ({
      id: skill.id,
      name: skill.name,
      sourceId: 'errpilot-builtin',
      sourceType: 'builtin',
      summary: skill.summary,
      content: skill.content,
      environment: skill.environment,
      score: scoreBuiltinSkill(skill, runtime),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const discovered = [];
  for (const source of sources) {
    if (!source.exists || source.kind === 'builtin') continue;
    const records = readSourceRecords(source);
    for (const record of records) {
      discovered.push({
        id: `${source.id}:${record.name}`,
        name: record.name,
        sourceId: source.id,
        sourceType: 'external',
        sourcePlatform: source.platform,
        sourcePath: source.path,
        summary: record.summary,
        content: record.summary,
        environment: 'auto',
        score: scoreExternalSkill(record, runtime),
      });
    }
  }

  const scoredExternal = discovered
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const limit = Number.isFinite(maxSelected) && maxSelected > 0 ? Math.min(8, maxSelected) : DEFAULT_MAX_SELECTED;
  const selected = [];

  const minBuiltins = runtime.environment === 'prod' ? 2 : 1;
  for (const entry of scoredBuiltins) {
    if (selected.length >= limit || selected.filter((item) => item.sourceType === 'builtin').length >= minBuiltins) break;
    selected.push(entry);
  }

  for (const entry of scoredBuiltins) {
    if (selected.length >= limit) break;
    if (selected.some((item) => item.id === entry.id)) continue;
    selected.push(entry);
  }

  for (const entry of scoredExternal) {
    if (selected.length >= limit) break;
    selected.push(entry);
  }

  return selected;
}

function trimContext(text, maxChars) {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 32).trimEnd()}\n[skills-context-truncated]`;
}

function buildSkillsPromptContext({ mode, environment, selectedSkills, activeSources }) {
  if (!selectedSkills.length) return '';

  const lines = [];
  lines.push(`ErrPilot skills runtime: mode=${mode}, environment=${environment}`);
  if (activeSources.length) {
    lines.push('Detected skill sources:');
    for (const source of activeSources.slice(0, 10)) {
      lines.push(`- ${source.platform} (${source.path}) => ${source.skillCount} skill(s)`);
    }
  }
  lines.push('Apply these skill playbooks only when they reduce risk and match the observed failure.');

  selectedSkills.forEach((skill, index) => {
    const label = skill.sourceType === 'builtin'
      ? `${skill.name} [builtin:${skill.environment}]`
      : `${skill.name} [external:${skill.sourcePlatform || 'custom'}]`;
    lines.push(`Skill ${index + 1}: ${label}`);
    if (skill.summary) lines.push(`Summary: ${skill.summary}`);
    if (skill.content) lines.push(`Guidance:\n${skill.content}`);
  });

  return lines.join('\n');
}

export function detectSkillSources({ workspaceRoot = process.cwd(), customPaths = [] } = {}) {
  const sources = buildSourceDefinitions({ workspaceRoot, customPaths });
  return sources.map((source) => {
    const records = readSourceRecords(source);
    return {
      ...source,
      exists: source.kind === 'builtin' ? true : existsSync(source.path),
      skillCount: records.length,
      skills: records.map((record) => record.name),
    };
  });
}

export function buildSkillsContext({
  workspaceRoot = process.cwd(),
  enabled,
  customPaths = [],
  mode = 'analyze',
  environment,
  errorText = '',
  maxSelected,
} = {}) {
  const normalizedMode = mode === 'fix' ? 'fix' : 'analyze';
  const isEnabled = typeof enabled === 'boolean' ? enabled : getConfig('skillsEnabled');
  const requestedEnvironment = normalizeEnvironment(environment || getConfig('skillsEnvironment'));

  if (isEnabled === false) {
    return {
      enabled: false,
      text: '',
      mode: normalizedMode,
      environment: null,
      requestedEnvironment,
      environmentReason: 'disabled',
      selectedSkills: [],
      sources: [],
    };
  }

  const sources = detectSkillSources({ workspaceRoot, customPaths });
  const activeSources = sources.filter((source) => source.exists && source.skillCount > 0);
  const env = inferSkillsEnvironment({ requestedEnvironment, errorText });

  const selectedSkills = selectSkills({
    mode: normalizedMode,
    environment: env.resolved,
    errorText,
    sources,
    maxSelected: Number(maxSelected || getConfig('skillsMaxSelected') || DEFAULT_MAX_SELECTED),
  });

  const contextMaxChars = Number(getConfig('skillsContextMaxChars') || DEFAULT_CONTEXT_MAX_CHARS);
  const text = trimContext(buildSkillsPromptContext({
    mode: normalizedMode,
    environment: env.resolved,
    selectedSkills,
    activeSources,
  }), Number.isFinite(contextMaxChars) && contextMaxChars > 400 ? contextMaxChars : DEFAULT_CONTEXT_MAX_CHARS);

  return {
    enabled: true,
    text,
    mode: normalizedMode,
    environment: env.resolved,
    requestedEnvironment: env.requested,
    environmentReason: env.reason,
    selectedSkills: selectedSkills.map((skill) => ({
      id: skill.id,
      name: skill.name,
      sourceId: skill.sourceId,
      sourceType: skill.sourceType,
      sourcePlatform: skill.sourcePlatform || 'errpilot',
      environment: skill.environment,
      score: skill.score,
      summary: skill.summary,
    })),
    sources,
  };
}
