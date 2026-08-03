import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

export interface SkillRecord {
  id: string;
  name: string;
  sourceId: string;
  sourceType: 'builtin' | 'external';
  sourcePlatform: string;
  sourcePath: string;
  environment: 'dev' | 'prod' | 'auto';
  modes: string[];
  keywords: string[];
  summary: string;
  content: string;
  enabled: boolean;
  score: number;
}

export interface SkillSource {
  id: string;
  platform: string;
  kind: 'builtin' | 'dir' | 'json';
  path: string;
  exists: boolean;
  skillCount: number;
  skills: string[];
  enabled: boolean;
}

export interface SkillsRuntime {
  mode: 'analyze' | 'fix';
  environment: 'dev' | 'prod';
  tokens: Set<string>;
}

const DEFAULT_MAX_SELECTED = 4;
const DEFAULT_CONTEXT_MAX_CHARS = 5200;

const BUILTIN_SKILLS: Array<{
  id: string;
  name: string;
  environment: 'dev' | 'prod';
  modes: string[];
  keywords: string[];
  summary: string;
  content: string;
}> = [
  {
    id: 'errpilot-dev-repro-loop',
    name: 'Dev Reproduction Loop',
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
    name: 'Dev Static Quality Gates',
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
    name: 'Dev Dependency Discipline',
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
    name: 'Prod Incident Triage',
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
    name: 'Prod Safe Rollout and Rollback',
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
    name: 'Prod Observability Standards',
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

function getWorkspaceRoot(): string | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  return folders[0].uri.fsPath;
}

function normalizeEnvironment(env: string): 'dev' | 'prod' | 'auto' {
  if (env === 'dev' || env === 'prod' || env === 'auto') return env;
  return 'auto';
}

function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function stripFrontmatter(markdown: string): string {
  const text = String(markdown || '');
  if (!text.startsWith('---\n')) return text;
  const closing = text.indexOf('\n---\n', 4);
  if (closing === -1) return text;
  return text.slice(closing + 5);
}

function summarizeSkillMarkdown(markdown: string, maxChars = 900): string {
  const text = stripFrontmatter(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\r/g, '');
  const lines = text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim().replace(/^[-*]\s+/, '').replace(/^#{1,6}\s+/, ''))
    .filter(Boolean);

  if (!lines.length) return '';
  const selected: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > maxChars) break;
    selected.push(line);
    size += line.length + 1;
    if (selected.length >= 8) break;
  }
  return selected.join('\n');
}

function listSkillRecordsFromDir(dirPath: string): Array<{ name: string; location: string; summary: string }> {
  if (!fs.existsSync(dirPath)) return [];
  const records: Array<{ name: string; location: string; summary: string }> = [];
  try {
    const items = fs.readdirSync(dirPath);
    for (const item of items) {
      const fullPath = path.join(dirPath, item);
      try {
        const stats = fs.statSync(fullPath);
        if (!stats.isDirectory()) continue;
        const skillFile = path.join(fullPath, 'SKILL.md');
        if (!fs.existsSync(skillFile)) continue;
        const markdown = fs.readFileSync(skillFile, 'utf8');
        records.push({
          name: item,
          location: skillFile,
          summary: summarizeSkillMarkdown(markdown),
        });
      } catch {
        // Ignore unreadable skill folders
      }
    }
  } catch {
    // Ignore unreadable directory
  }
  return records.sort((a, b) => a.name.localeCompare(b.name));
}

function listSkillRecordsFromJson(filePath: string): Array<{ name: string; location: string; summary: string }> {
  if (!fs.existsSync(filePath)) return [];
  try {
    const payload = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const rawSkills = Array.isArray(payload?.skills) ? payload.skills : [];
    const records: Array<{ name: string; location: string; summary: string }> = [];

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
        .map((entry: unknown) => (typeof entry === 'string' ? entry.trim() : ''))
        .find(Boolean);
      if (!name) continue;

      let summary = typeof item.summary === 'string' ? item.summary.trim() : '';
      if (!summary && typeof item.description === 'string') summary = item.description.trim();
      if (!summary && typeof item.content === 'string') summary = summarizeSkillMarkdown(item.content);

      const skillPath = resolveSkillJsonPath(filePath, item.path);
      if (!summary && skillPath && fs.existsSync(skillPath)) {
        try {
          summary = summarizeSkillMarkdown(fs.readFileSync(skillPath, 'utf8'));
        } catch {
          // Ignore unreadable external references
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

function resolveSkillJsonPath(baseFilePath: string, maybePath: string | null | undefined): string | null {
  if (typeof maybePath !== 'string' || !maybePath.trim()) return null;
  const normalized = maybePath.trim();
  return path.isAbsolute(normalized)
    ? normalized
    : path.resolve(path.dirname(baseFilePath), normalized);
}

function buildSourceDefinitions(workspaceRoot: string, customPaths: string[]): SkillSource[] {
  const home = os.homedir();
  const config = vscode.workspace.getConfiguration('errpilot');
  const configuredCustom = config.get<string[]>('skillsCustomPaths') || [];
  const allCustom = [...new Set([...configuredCustom, ...customPaths])];

  return [
    { id: 'errpilot-builtin', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/skills', exists: true, skillCount: BUILTIN_SKILLS.length, skills: BUILTIN_SKILLS.map((s) => s.name), enabled: true },
    { id: 'codex-global', platform: 'codex', kind: 'dir', path: path.join(home, '.codex', 'skills'), exists: false, skillCount: 0, skills: [], enabled: true },
    { id: 'claude-global', platform: 'claude', kind: 'dir', path: path.join(home, '.claude', 'skills'), exists: false, skillCount: 0, skills: [], enabled: true },
    { id: 'codex-workspace', platform: 'codex', kind: 'dir', path: path.join(workspaceRoot, '.codex', 'skills'), exists: false, skillCount: 0, skills: [], enabled: true },
    { id: 'claude-workspace', platform: 'claude', kind: 'dir', path: path.join(workspaceRoot, '.claude', 'skills'), exists: false, skillCount: 0, skills: [], enabled: true },
    { id: 'vscode-workspace', platform: 'vscode', kind: 'json', path: path.join(workspaceRoot, '.vscode', 'skills.json'), exists: false, skillCount: 0, skills: [], enabled: true },
    ...allCustom.map((entry, index) => ({
      id: `custom-${index + 1}`,
      platform: 'custom',
      kind: 'dir' as const,
      path: String(entry),
      exists: false,
      skillCount: 0,
      skills: [],
      enabled: true,
    })),
  ];
}

function readSourceRecords(source: SkillSource): Array<{ name: string; location: string; summary: string }> {
  if (source.kind === 'builtin') {
    return BUILTIN_SKILLS.map((skill) => ({
      name: skill.name,
      location: skill.id,
      summary: skill.summary,
    })).sort((a, b) => a.name.localeCompare(b.name));
  }
  if (source.kind === 'json') return listSkillRecordsFromJson(source.path);
  return listSkillRecordsFromDir(source.path);
}

function scoreBuiltinSkill(skill: typeof BUILTIN_SKILLS[0], runtime: SkillsRuntime): number {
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

function scoreExternalSkill(record: { name: string; summary: string }, runtime: SkillsRuntime): number {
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

function inferFromRuntimeSignals(errorText: string): { environment: 'dev' | 'prod'; reason: string } {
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

export function inferSkillsEnvironment(requestedEnvironment = 'auto', errorText = ''): { requested: string; resolved: string; reason: string } {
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

export function detectSkillSources(workspaceRoot?: string, customPaths: string[] = []): SkillSource[] {
  const root = workspaceRoot || getWorkspaceRoot() || process.cwd();
  const sources = buildSourceDefinitions(root, customPaths);

  return sources.map((source) => {
    if (source.kind === 'builtin') {
      return { ...source, exists: true, skillCount: BUILTIN_SKILLS.length, skills: BUILTIN_SKILLS.map((s) => s.name) };
    }
    const exists = fs.existsSync(source.path);
    const records = exists ? readSourceRecords(source) : [];
    return {
      ...source,
      exists,
      skillCount: records.length,
      skills: records.map((r) => r.name),
    };
  });
}

export function selectSkillsForContext(
  errorText: string,
  mode: 'analyze' | 'fix' = 'analyze',
  environment: 'dev' | 'prod' | 'auto' = 'auto',
  workspaceRoot?: string,
  customPaths: string[] = [],
  maxSelected?: number
): SkillRecord[] {
  const root = workspaceRoot || getWorkspaceRoot() || process.cwd();
  const env = inferSkillsEnvironment(environment, errorText);
  const resolvedEnv = env.resolved as 'dev' | 'prod';
  const sources = detectSkillSources(root, customPaths);
  const enabledSources = sources.filter((s) => s.enabled);

  const runtime: SkillsRuntime = {
    mode,
    environment: resolvedEnv,
    tokens: new Set(tokenize(errorText)),
  };

  const limit = Number.isFinite(maxSelected) && maxSelected! > 0 ? Math.min(8, maxSelected!) : DEFAULT_MAX_SELECTED;

  const scoredBuiltins = BUILTIN_SKILLS
    .map((skill) => ({
      id: skill.id,
      name: skill.name,
      sourceId: 'errpilot-builtin',
      sourceType: 'builtin' as const,
      sourcePlatform: 'errpilot',
      sourcePath: 'errpilot://builtin/skills',
      environment: skill.environment,
      modes: skill.modes,
      keywords: skill.keywords,
      summary: skill.summary,
      content: skill.content,
      enabled: true,
      score: scoreBuiltinSkill(skill, runtime),
    }))
    .filter((entry) => entry.score > 0 && !isSkillDisabled(entry.id))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const discovered: SkillRecord[] = [];
  for (const source of enabledSources) {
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
        environment: 'auto',
        modes: [],
        keywords: [],
        summary: record.summary,
        content: record.summary,
        enabled: true,
        score: scoreExternalSkill(record, runtime),
      });
    }
  }

  const scoredExternal = discovered
    .filter((entry) => entry.score > 0 && !isSkillDisabled(entry.id))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const selected: SkillRecord[] = [];
  const minBuiltins = resolvedEnv === 'prod' ? 2 : 1;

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

export function buildSkillsPrompt(selectedSkills: SkillRecord[], mode: string, environment: string, activeSources: SkillSource[]): string {
  if (!selectedSkills.length) return '';

  const lines: string[] = [];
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

export async function showSkillsBrowser(): Promise<void> {
  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const sources = detectSkillSources(workspaceRoot);
  const activeSources = sources.filter((s) => s.exists && s.skillCount > 0);
  const config = vscode.workspace.getConfiguration('errpilot');
  const skillsEnabled = config.get<boolean>('skillsEnabled', true);
  const skillsEnv = config.get<string>('skillsEnvironment', 'auto');

  if (!skillsEnabled) {
    const action = await vscode.window.showInformationMessage(
      'Skills are disabled. Would you like to enable them?',
      'Enable',
      'Cancel'
    );
    if (action === 'Enable') {
      await config.update('skillsEnabled', true, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage('Skills enabled.');
    }
    return;
  }

  const sourceItems: Array<{ label: string; description: string; detail: string; source: SkillSource; action?: string }> = activeSources.map((s) => ({
    label: `$(folder) ${s.platform}`,
    description: `${s.skillCount} skills`,
    detail: s.path,
    source: s,
  }));

  sourceItems.push({
    label: '$(list-flat) Show All Skills',
    description: `${sources.reduce((sum, s) => sum + s.skillCount, 0)} total`,
    detail: `${sources.length} sources`,
    source: sources[0],
    action: 'all',
  });

  sourceItems.push({
    label: '$(gear) Skills Settings',
    description: `Environment: ${skillsEnv}`,
    detail: 'Configure skills behavior',
    source: sources[0],
    action: 'settings',
  });

  sourceItems.push({
    label: '$(preview) Score Preview',
    description: 'Test skill scoring',
    detail: 'Enter error text to see scoring',
    source: sources[0],
    action: 'preview',
  });

  sourceItems.push({
    label: '$(add) Create Custom Skill',
    description: 'Add a new skill',
    detail: 'Create in workspace directory',
    source: sources[0],
    action: 'create',
  });

  const selectedSource = await vscode.window.showQuickPick(sourceItems, {
    placeHolder: 'Browse skills by source',
  });

  if (!selectedSource) return;

  if (selectedSource.action === 'settings') {
    await showSkillsSettings();
    return;
  }

  if (selectedSource.action === 'preview') {
    await showScorePreview();
    return;
  }

  if (selectedSource.action === 'create') {
    await createCustomSkill();
    return;
  }

  if (selectedSource.action === 'all') {
    await showAllSkills(sources);
    return;
  }

  await showSourceSkills(selectedSource.source);
}

async function showAllSkills(sources: SkillSource[]): Promise<void> {
  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const allSkills: SkillRecord[] = [];

  for (const source of sources) {
    if (!source.exists) continue;
    const records = readSourceRecords(source);
    for (const record of records) {
      allSkills.push({
        id: `${source.id}:${record.name}`,
        name: record.name,
        sourceId: source.id,
        sourceType: source.kind === 'builtin' ? 'builtin' : 'external',
        sourcePlatform: source.platform,
        sourcePath: source.path,
        environment: 'auto',
        modes: [],
        keywords: [],
        summary: record.summary,
        content: record.summary,
        enabled: true,
        score: 0,
      });
    }
  }

  if (allSkills.length === 0) {
    void vscode.window.showInformationMessage('No skills found.');
    return;
  }

  const quickPick = vscode.window.createQuickPick();
  quickPick.placeholder = `Browse ${allSkills.length} skills (click icon to toggle)`;
  quickPick.matchOnDescription = true;

  const refreshItems = () => {
    quickPick.items = allSkills.map((s) => {
      const disabled = isSkillDisabled(s.id);
      return {
        label: `${disabled ? '$(circle-slash)' : '$(check)'} ${s.name}`,
        description: s.sourceType === 'builtin' ? 'builtin' : s.sourcePlatform,
        detail: s.summary.substring(0, 80),
        skill: s,
        buttons: [{
          iconPath: new vscode.ThemeIcon(disabled ? 'circle-slash' : 'check'),
          tooltip: disabled ? 'Enable skill' : 'Disable skill',
        }],
      };
    });
  };

  refreshItems();

  quickPick.onDidTriggerItemButton(async (e) => {
    const item = e.item as any;
    if (item.skill) {
      const wasDisabled = await toggleSkillDisabled(item.skill.id);
      void vscode.window.showInformationMessage(`${item.skill.name} ${wasDisabled ? 'disabled' : 'enabled'}`);
      refreshItems();
    }
  });

  quickPick.onDidAccept(async () => {
    const selected = quickPick.selectedItems[0] as any;
    if (selected?.skill) {
      quickPick.hide();
      await showSkillDetails(selected.skill);
    }
  });

  quickPick.show();
}

async function showSourceSkills(source: SkillSource): Promise<void> {
  const records = readSourceRecords(source);

  if (records.length === 0) {
    void vscode.window.showInformationMessage(`No skills found in ${source.platform} source.`);
    return;
  }

  const quickPick = vscode.window.createQuickPick();
  quickPick.placeholder = `${source.platform} skills (${records.length}) - click icon to toggle`;

  const refreshItems = () => {
    quickPick.items = records.map((r) => {
      const skillId = `${source.id}:${r.name}`;
      const disabled = isSkillDisabled(skillId);
      return {
        label: `${disabled ? '$(circle-slash)' : '$(check)'} ${r.name}`,
        description: source.platform,
        detail: r.summary.substring(0, 80),
        record: r,
        source,
        skillId,
        buttons: [{
          iconPath: new vscode.ThemeIcon(disabled ? 'circle-slash' : 'check'),
          tooltip: disabled ? 'Enable skill' : 'Disable skill',
        }],
      };
    });
  };

  refreshItems();

  quickPick.onDidTriggerItemButton(async (e) => {
    const item = e.item as any;
    if (item.skillId) {
      const wasDisabled = await toggleSkillDisabled(item.skillId);
      void vscode.window.showInformationMessage(`${item.record.name} ${wasDisabled ? 'disabled' : 'enabled'}`);
      refreshItems();
    }
  });

  quickPick.onDidAccept(async () => {
    const selected = quickPick.selectedItems[0] as any;
    if (selected?.record) {
      quickPick.hide();
      await showSkillRecordDetails(selected.record, selected.source);
    }
  });

  quickPick.show();
}

async function showSkillDetails(skill: SkillRecord): Promise<void> {
  const content = [
    `# ${skill.name}`,
    '',
    `**Source:** ${skill.sourceType === 'builtin' ? 'Built-in' : skill.sourcePlatform}`,
    `**Environment:** ${skill.environment}`,
    `**Score:** ${skill.score}`,
    '',
    '## Summary',
    skill.summary,
    '',
    skill.content ? '## Guidance\n\n' + skill.content : '',
  ].filter(Boolean).join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

async function showSkillRecordDetails(record: { name: string; location: string; summary: string }, source: SkillSource): Promise<void> {
  if (source.kind === 'builtin') {
    const builtin = BUILTIN_SKILLS.find((s) => s.name === record.name);
    if (builtin) {
      await showSkillDetails({
        id: builtin.id,
        name: builtin.name,
        sourceId: source.id,
        sourceType: 'builtin',
        sourcePlatform: source.platform,
        sourcePath: source.path,
        environment: builtin.environment,
        modes: builtin.modes,
        keywords: builtin.keywords,
        summary: builtin.summary,
        content: builtin.content,
        enabled: true,
        score: 0,
      });
    }
    return;
  }

  if (source.kind === 'dir') {
    const skillFile = path.join(source.path, record.name, 'SKILL.md');
    if (fs.existsSync(skillFile)) {
      const uri = vscode.Uri.file(skillFile);
      await vscode.window.showTextDocument(uri, { preview: true });
    }
    return;
  }

  if (source.kind === 'json') {
    const uri = vscode.Uri.file(source.path);
    await vscode.window.showTextDocument(uri, { preview: true });
  }
}

async function showSkillsSettings(): Promise<void> {
  const config = vscode.workspace.getConfiguration('errpilot');
  const currentEnabled = config.get<boolean>('skillsEnabled', true);
  const currentEnv = config.get<string>('skillsEnvironment', 'auto');
  const currentMax = config.get<number>('skillsMaxSelected', DEFAULT_MAX_SELECTED);
  const currentPaths = config.get<string[]>('skillsCustomPaths', []);

  const items = [
    {
      label: currentEnabled ? '$(check)' : '$(circle-large-outline)',
      description: 'Skills enabled',
      detail: currentEnabled ? 'ON' : 'OFF',
      action: 'toggle',
    },
    {
      label: '$(globe)',
      description: `Environment: ${currentEnv}`,
      detail: 'dev, prod, or auto',
      action: 'environment',
    },
    {
      label: '$(diff-modified)',
      description: `Max selected: ${currentMax}`,
      detail: 'Maximum skills per context',
      action: 'maxSelected',
    },
    {
      label: '$(folder)',
      description: `Custom paths: ${currentPaths.length}`,
      detail: currentPaths.join(', ') || 'None',
      action: 'customPaths',
    },
  ];

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Configure skills settings',
  });

  if (!selected) return;

  if (selected.action === 'toggle') {
    await config.update('skillsEnabled', !currentEnabled, vscode.ConfigurationTarget.Global);
    void vscode.window.showInformationMessage(`Skills ${!currentEnabled ? 'enabled' : 'disabled'}.`);
  } else if (selected.action === 'environment') {
    const envs = [
      { label: 'auto', description: 'Auto-detect from runtime signals' },
      { label: 'dev', description: 'Development-focused skills' },
      { label: 'prod', description: 'Production-focused skills' },
    ];
    const env = await vscode.window.showQuickPick(envs, { placeHolder: 'Select environment' });
    if (env) {
      await config.update('skillsEnvironment', env.label, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`Skills environment set to ${env.label}.`);
    }
  } else if (selected.action === 'maxSelected') {
    const max = await vscode.window.showInputBox({
      prompt: 'Maximum skills selected',
      value: String(currentMax),
      validateInput: (v) => {
        const n = Number(v);
        return (n >= 1 && n <= 8) ? null : 'Must be between 1 and 8';
      },
    });
    if (max) {
      await config.update('skillsMaxSelected', Number(max), vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`Max skills set to ${max}.`);
    }
  } else if (selected.action === 'customPaths') {
    const newPaths = await vscode.window.showInputBox({
      prompt: 'Custom skill paths (comma-separated)',
      value: currentPaths.join(', '),
      placeHolder: '/path/to/skills,/another/path',
    });
    if (newPaths !== undefined) {
      const paths = newPaths.split(',').map((p) => p.trim()).filter(Boolean);
      await config.update('skillsCustomPaths', paths, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`Custom paths updated (${paths.length}).`);
    }
  }
}

async function showScorePreview(): Promise<void> {
  const errorText = await vscode.window.showInputBox({
    prompt: 'Enter error text to preview skill scoring',
    placeHolder: 'Paste an error message or stack trace',
  });

  if (!errorText) return;

  const skills = selectSkillsForContext(errorText, 'analyze', 'auto');

  if (skills.length === 0) {
    void vscode.window.showInformationMessage('No skills matched this error text.');
    return;
  }

  const content = [
    '# Skill Score Preview',
    '',
    `**Error:** \`${errorText.substring(0, 100)}${errorText.length > 100 ? '...' : ''}\``,
    `**Matched Skills:** ${skills.length}`,
    '',
    ...skills.map((s, i) => `${i + 1}. **${s.name}** (score: ${s.score}) [${s.sourceType}:${s.sourcePlatform}]\n   ${s.summary}`),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function createCustomSkill(): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const name = await vscode.window.showInputBox({
    prompt: 'Skill name (kebab-case)',
    placeHolder: 'e.g., my-custom-skill',
    validateInput: (v) => {
      if (!v || !v.trim()) return 'Name is required';
      if (!/^[a-z0-9-]+$/.test(v)) return 'Use lowercase letters, numbers, and hyphens only';
      if (v.length > 50) return 'Name must be 50 characters or less';
      return null;
    },
  });

  if (!name) return;

  const skillsDir = path.join(workspaceRoot, '.errpilot', 'skills', name);
  if (fs.existsSync(skillsDir)) {
    const overwrite = await vscode.window.showWarningMessage(
      `Skill "${name}" already exists. Overwrite?`,
      'Overwrite',
      'Cancel'
    );
    if (overwrite !== 'Overwrite') return;
  } else {
    fs.mkdirSync(skillsDir, { recursive: true });
  }

  const environment = await vscode.window.showQuickPick(
    [
      { label: 'auto', description: 'Auto-detect from runtime signals' },
      { label: 'dev', description: 'Development-focused skills' },
      { label: 'prod', description: 'Production-focused skills' },
    ],
    { placeHolder: 'Select environment mode' }
  );

  if (!environment) return;

  const template = [
    `---`,
    `name: ${name}`,
    `environment: ${environment.label}`,
    `version: 1.0.0`,
    `author: ${os.userInfo().username}`,
    `created: ${new Date().toISOString().split('T')[0]}`,
    `---`,
    '',
    `# ${name}`,
    '',
    `## Summary`,
    '',
    `Brief description of what this skill does and when it should be activated.`,
    '',
    `## When to Use`,
    '',
    `- Describe the error patterns, file types, or contexts that trigger this skill`,
    `- List specific keywords or signatures that indicate this skill should apply`,
    '',
    `## Guidance`,
    '',
    `Detailed instructions for the AI when this skill is active.`,
    '',
    `### Steps`,
    '',
    `1. First step to take`,
    `2. Second step to take`,
    `3. Third step to take`,
    '',
    `### Examples`,
    '',
    `\`\`\`typescript`,
    `// Example of what to do`,
    `const result = analyzeError(error);`,
    `\`\`\``,
    '',
    `## Keywords`,
    '',
    `- keyword1`,
    `- keyword2`,
    `- keyword3`,
    '',
  ].join('\n');

  const skillFile = path.join(skillsDir, 'SKILL.md');
  fs.writeFileSync(skillFile, template, 'utf8');

  void vscode.window.showInformationMessage(`Custom skill "${name}" created at ${skillFile}`);

  const doc = await vscode.workspace.openTextDocument({
    content: template,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: false });

  void vscode.window.showInformationMessage(
    'Edit the skill template and save to activate. The file watcher will detect changes.'
  );
}

export async function editSkill(skillId: string): Promise<void> {
  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const sources = detectSkillSources(workspaceRoot);

  let skillPath: string | null = null;
  for (const source of sources) {
    if (!source.exists) continue;
    const records = readSourceRecords(source);
    for (const record of records) {
      if (record.name === skillId || `${source.id}:${record.name}` === skillId) {
        skillPath = record.location;
        break;
      }
    }
    if (skillPath) break;
  }

  if (!skillPath || !fs.existsSync(skillPath)) {
    void vscode.window.showErrorMessage(`Skill file not found: ${skillId}`);
    return;
  }

  const uri = vscode.Uri.file(skillPath);
  await vscode.window.showTextDocument(uri);
}

export async function validateSkill(skillId: string): Promise<string[]> {
  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const sources = detectSkillSources(workspaceRoot);
  const issues: string[] = [];

  let skillPath: string | null = null;
  let skillName = skillId;
  for (const source of sources) {
    if (!source.exists) continue;
    const records = readSourceRecords(source);
    for (const record of records) {
      if (record.name === skillId || `${source.id}:${record.name}` === skillId) {
        skillPath = record.location;
        skillName = record.name;
        break;
      }
    }
    if (skillPath) break;
  }

  if (!skillPath || !fs.existsSync(skillPath)) {
    return [`Skill file not found: ${skillId}`];
  }

  const content = fs.readFileSync(skillPath, 'utf8');

  if (!content.includes('---')) {
    issues.push('Missing YAML front matter (--- delimiters)');
  }

  if (!content.match(/^name:\s+/m)) {
    issues.push('Missing "name" field in front matter');
  }

  if (!content.match(/^environment:\s+(dev|prod|auto)/m)) {
    issues.push('Missing or invalid "environment" field (must be dev, prod, or auto)');
  }

  if (!content.includes('## Summary') && !content.includes('## Guidance')) {
    issues.push('Missing Summary or Guidance sections');
  }

  if (content.length < 100) {
    issues.push('Skill content is very short (< 100 characters)');
  }

  if (issues.length === 0) {
    void vscode.window.showInformationMessage(`Skill "${skillName}" passed validation ✓`);
  } else {
    void vscode.window.showWarningMessage(`Skill "${skillName}" has ${issues.length} issue(s): ${issues.join('; ')}`);
  }

  return issues;
}

export interface SkillExportData {
  version: string;
  exportedAt: string;
  skills: Array<{
    name: string;
    environment: string;
    content: string;
  }>;
}

export async function exportSkills(): Promise<void> {
  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const skillsDir = path.join(workspaceRoot, '.errpilot', 'skills');
  if (!fs.existsSync(skillsDir)) {
    void vscode.window.showInformationMessage('No custom skills to export.');
    return;
  }

  const skillFolders = fs.readdirSync(skillsDir).filter((f) => {
    const fullPath = path.join(skillsDir, f);
    return fs.statSync(fullPath).isDirectory();
  });

  if (skillFolders.length === 0) {
    void vscode.window.showInformationMessage('No custom skills to export.');
    return;
  }

  const exportData: SkillExportData = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    skills: [],
  };

  for (const folder of skillFolders) {
    const skillFile = path.join(skillsDir, folder, 'SKILL.md');
    if (fs.existsSync(skillFile)) {
      const content = fs.readFileSync(skillFile, 'utf8');
      const envMatch = content.match(/^environment:\s+(.+)$/m);
      exportData.skills.push({
        name: folder,
        environment: envMatch ? envMatch[1].trim() : 'auto',
        content,
      });
    }
  }

  const saveUri = await vscode.window.showSaveDialog({
    filters: { 'Skill Export': ['json'] },
    defaultUri: vscode.Uri.file(path.join(workspaceRoot, `errpilot-skills-${new Date().toISOString().split('T')[0]}.json`)),
    title: 'Export Skills',
  });

  if (!saveUri) return;

  fs.writeFileSync(saveUri.fsPath, JSON.stringify(exportData, null, 2), 'utf8');
  void vscode.window.showInformationMessage(`Exported ${exportData.skills.length} skills to ${saveUri.fsPath}`);
}

export async function importSkills(): Promise<void> {
  const openUri = await vscode.window.showOpenDialog({
    filters: { 'Skill Export': ['json'] },
    canSelectMany: false,
    title: 'Import Skills',
  });

  if (!openUri || openUri.length === 0) return;

  const content = fs.readFileSync(openUri[0].fsPath, 'utf8');
  let exportData: SkillExportData;

  try {
    exportData = JSON.parse(content);
  } catch {
    void vscode.window.showErrorMessage('Invalid skill export file.');
    return;
  }

  if (!exportData.skills || !Array.isArray(exportData.skills)) {
    void vscode.window.showErrorMessage('Invalid skill export format.');
    return;
  }

  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const skillsDir = path.join(workspaceRoot, '.errpilot', 'skills');
  let imported = 0;
  let skipped = 0;

  for (const skill of exportData.skills) {
    const skillDir = path.join(skillsDir, skill.name);
    const skillFile = path.join(skillDir, 'SKILL.md');

    if (fs.existsSync(skillFile)) {
      const overwrite = await vscode.window.showWarningMessage(
        `Skill "${skill.name}" already exists. Overwrite?`,
        'Overwrite All',
        'Overwrite',
        'Skip'
      );

      if (overwrite === 'Skip') {
        skipped++;
        continue;
      }

      if (overwrite === 'Overwrite All') {
        fs.mkdirSync(skillDir, { recursive: true });
        fs.writeFileSync(skillFile, skill.content, 'utf8');
        imported++;
        continue;
      }

      if (overwrite === 'Overwrite') {
        fs.mkdirSync(skillDir, { recursive: true });
        fs.writeFileSync(skillFile, skill.content, 'utf8');
        imported++;
        continue;
      }

      skipped++;
      continue;
    }

    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(skillFile, skill.content, 'utf8');
    imported++;
  }

  void vscode.window.showInformationMessage(`Imported ${imported} skills${skipped > 0 ? `, skipped ${skipped}` : ''}.`);
}

export interface SkillEffectivenessRecord {
  skillId: string;
  skillName: string;
  timestamp: string;
  outcome: 'accepted' | 'rejected' | 'partial';
  mode: 'analyze' | 'fix';
}

const SKILL_EFFECTIVENESS_KEY = 'errpilot.skillEffectiveness';

export function getSkillEffectiveness(): SkillEffectivenessRecord[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<SkillEffectivenessRecord[]>('skillEffectiveness') || [];
}

export async function recordSkillEffectiveness(records: SkillEffectivenessRecord[]): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const history = cfg.get<SkillEffectivenessRecord[]>('skillEffectiveness') || [];
  history.push(...records);
  const maxEntries = 500;
  if (history.length > maxEntries) {
    history.splice(0, history.length - maxEntries);
  }
  await cfg.update('skillEffectiveness', history, vscode.ConfigurationTarget.Global);
}

export async function showSkillEffectiveness(): Promise<void> {
  const effectiveness = getSkillEffectiveness();

  if (effectiveness.length === 0) {
    void vscode.window.showInformationMessage('No skill effectiveness data yet. Accept or reject fixes to start tracking.');
    return;
  }

  const skillStats: Record<string, { accepted: number; rejected: number; partial: number; total: number }> = {};

  for (const record of effectiveness) {
    if (!skillStats[record.skillName]) {
      skillStats[record.skillName] = { accepted: 0, rejected: 0, partial: 0, total: 0 };
    }
    skillStats[record.skillName][record.outcome]++;
    skillStats[record.skillName].total++;
  }

  const sorted = Object.entries(skillStats)
    .sort((a, b) => {
      const rateA = a[1].total > 0 ? a[1].accepted / a[1].total : 0;
      const rateB = b[1].total > 0 ? b[1].accepted / b[1].total : 0;
      return rateB - rateA || b[1].total - a[1].total;
    });

  const content = [
    `# Skill Effectiveness Report`,
    '',
    `**Total Records:** ${effectiveness.length}`,
    `**Unique Skills:** ${Object.keys(skillStats).length}`,
    '',
    '## Skills by Acceptance Rate',
    '',
    ...sorted.map(([name, stats], i) => {
      const rate = stats.total > 0 ? Math.round((stats.accepted / stats.total) * 100) : 0;
      return `${i + 1}. **${name}** - ${rate}% acceptance (${stats.accepted}/${stats.total})`;
    }),
    '',
    '## Detailed Stats',
    '',
    ...sorted.map(([name, stats]) => {
      const rate = stats.total > 0 ? Math.round((stats.accepted / stats.total) * 100) : 0;
      return [
        `### ${name}`,
        `- **Acceptance Rate:** ${rate}%`,
        `- **Accepted:** ${stats.accepted}`,
        `- **Rejected:** ${stats.rejected}`,
        `- **Partial:** ${stats.partial}`,
        `- **Total Uses:** ${stats.total}`,
        '',
      ];
    }).flat(),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function clearSkillEffectiveness(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('skillEffectiveness', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('Skill effectiveness data cleared.');
}

export function getSkillsStatus(): { enabled: boolean; environment: string; sources: number; totalSkills: number } {
  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const config = vscode.workspace.getConfiguration('errpilot');
  const enabled = config.get<boolean>('skillsEnabled', true);
  const environment = config.get<string>('skillsEnvironment', 'auto');
  const sources = detectSkillSources(workspaceRoot);
  const activeSources = sources.filter((s) => s.exists && s.skillCount > 0);
  const totalSkills = sources.reduce((sum, s) => sum + s.skillCount, 0);

  return { enabled, environment, sources: activeSources.length, totalSkills };
}

export async function scoreSelection(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor.');
    return;
  }

  const selectedText = editor.document.getText(editor.selection);
  if (!selectedText) {
    void vscode.window.showWarningMessage('No text selected. Select code or error text to score.');
    return;
  }

  const skills = selectSkillsForContext(selectedText, 'analyze', 'auto');

  if (skills.length === 0) {
    void vscode.window.showInformationMessage('No skills matched the selected text.');
    return;
  }

  const content = [
    `# Skill Match for Selection`,
    '',
    `**File:** ${path.basename(editor.document.fileName)}`,
    `**Language:** ${editor.document.languageId}`,
    `**Selection:** ${selectedText.substring(0, 100)}${selectedText.length > 100 ? '...' : ''}`,
    `**Matched Skills:** ${skills.length}`,
    '',
    ...skills.map((s, i) => `${i + 1}. **${s.name}** (score: ${s.score}) [${s.sourceType}:${s.sourcePlatform}]\n   ${s.summary}`),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

const LANGUAGE_SKILL_MAP: Record<string, string[]> = {
  typescript: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  javascript: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  python: ['Dev Static Quality Gates', 'Dev Reproduction Loop', 'Dev Dependency Discipline'],
  java: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  go: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  rust: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  ruby: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  php: ['Dev Static Quality Gates', 'Dev Reproduction Loop'],
  dockerfile: ['Prod Safe Rollout and Rollback'],
  yaml: ['Prod Observability Standards'],
  json: ['Dev Dependency Discipline'],
};

export async function recommendSkillsForFile(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor.');
    return;
  }

  const languageId = editor.document.languageId;
  const recommendedNames = LANGUAGE_SKILL_MAP[languageId] || [];

  if (recommendedNames.length === 0) {
    void vscode.window.showInformationMessage(`No specific skill recommendations for ${languageId} files.`);
    return;
  }

  const workspaceRoot = getWorkspaceRoot() || process.cwd();
  const sources = detectSkillSources(workspaceRoot);
  const allSkills: SkillRecord[] = [];

  for (const source of sources) {
    if (!source.exists) continue;
    const records = readSourceRecords(source);
    for (const record of records) {
      const builtin = BUILTIN_SKILLS.find((s) => s.name === record.name);
      allSkills.push({
        id: `${source.id}:${record.name}`,
        name: record.name,
        sourceId: source.id,
        sourceType: source.kind === 'builtin' ? 'builtin' : 'external',
        sourcePlatform: source.platform,
        sourcePath: source.path,
        environment: builtin?.environment || 'auto',
        modes: builtin?.modes || [],
        keywords: builtin?.keywords || [],
        summary: record.summary,
        content: builtin?.content || record.summary,
        enabled: true,
        score: 0,
      });
    }
  }

  const recommended = allSkills.filter((s) => recommendedNames.includes(s.name));

  if (recommended.length === 0) {
    void vscode.window.showInformationMessage(`No skills found for ${languageId} recommendations.`);
    return;
  }

  const content = [
    `# Skill Recommendations for ${languageId}`,
    '',
    `**File:** ${path.basename(editor.document.fileName)}`,
    `**Recommended Skills:** ${recommended.length}`,
    '',
    ...recommended.map((s, i) => `${i + 1}. **${s.name}** [${s.sourceType}:${s.environment}]\n   ${s.summary}`),
    '',
    'Run "ErrPilot: Score Selection with Skills" on error text to see live skill matching.',
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

const DISABLED_SKILLS_KEY = 'errpilot.disabledSkills';

export function getDisabledSkills(): string[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<string[]>('skillsDisabledIds') || [];
}

export async function toggleSkillDisabled(skillId: string): Promise<boolean> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const disabled = cfg.get<string[]>('skillsDisabledIds') || [];
  const idx = disabled.indexOf(skillId);
  if (idx >= 0) {
    disabled.splice(idx, 1);
    await cfg.update('skillsDisabledIds', disabled, vscode.ConfigurationTarget.Global);
    return false;
  } else {
    disabled.push(skillId);
    await cfg.update('skillsDisabledIds', disabled, vscode.ConfigurationTarget.Global);
    return true;
  }
}

export function isSkillDisabled(skillId: string): boolean {
  return getDisabledSkills().includes(skillId);
}

let skillFileWatcher: vscode.FileSystemWatcher | null = null;

export function startSkillFileWatcher(context: vscode.ExtensionContext): void {
  if (skillFileWatcher) {
    skillFileWatcher.dispose();
  }

  const workspaceRoot = getWorkspaceRoot();
  if (!workspaceRoot) return;

  const pattern = new vscode.RelativePattern(workspaceRoot, '.errpilot/skills/**/SKILL.md');
  skillFileWatcher = vscode.workspace.createFileSystemWatcher(pattern, false, false, false);

  skillFileWatcher.onDidChange((uri) => {
    void vscode.window.showInformationMessage(`Skill file updated: ${path.basename(path.dirname(uri.fsPath))}`);
  });

  skillFileWatcher.onDidCreate((uri) => {
    void vscode.window.showInformationMessage(`New skill detected: ${path.basename(path.dirname(uri.fsPath))}`);
  });

  skillFileWatcher.onDidDelete((uri) => {
    void vscode.window.showInformationMessage(`Skill file removed: ${path.basename(path.dirname(uri.fsPath))}`);
  });

  context.subscriptions.push(skillFileWatcher);
}

export function stopSkillFileWatcher(): void {
  if (skillFileWatcher) {
    skillFileWatcher.dispose();
    skillFileWatcher = null;
  }
}

export interface SkillUsageRecord {
  timestamp: string;
  mode: 'analyze' | 'fix';
  environment: 'dev' | 'prod';
  skills: Array<{ id: string; name: string; score: number; sourceType: string }>;
  errorSample: string;
}

const SKILL_HISTORY_KEY = 'errpilot.skillHistory';
const MAX_HISTORY_ENTRIES = 100;

export function getSkillHistory(): SkillUsageRecord[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<SkillUsageRecord[]>('skillHistory') || [];
}

export async function recordSkillUsage(record: SkillUsageRecord): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const history = cfg.get<SkillUsageRecord[]>('skillHistory') || [];
  history.unshift(record);
  if (history.length > MAX_HISTORY_ENTRIES) {
    history.length = MAX_HISTORY_ENTRIES;
  }
  await cfg.update('skillHistory', history, vscode.ConfigurationTarget.Global);
}

export async function clearSkillHistory(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('skillHistory', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('Skill history cleared.');
}

export async function showSkillHistory(): Promise<void> {
  const history = getSkillHistory();

  if (history.length === 0) {
    void vscode.window.showInformationMessage('No skill usage history yet. Run an analysis or fix to start tracking.');
    return;
  }

  const skillCounts: Record<string, number> = {};
  for (const entry of history) {
    for (const skill of entry.skills) {
      skillCounts[skill.name] = (skillCounts[skill.name] || 0) + 1;
    }
  }

  const topSkills = Object.entries(skillCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const content = [
    `# Skill Usage History`,
    '',
    `**Total Runs:** ${history.length}`,
    `**Unique Skills Used:** ${Object.keys(skillCounts).length}`,
    '',
    '## Top Skills by Usage',
    '',
    ...topSkills.map(([name, count], i) => `${i + 1}. **${name}** - used ${count} times`),
    '',
    '## Recent Runs',
    '',
    ...history.slice(0, 20).map((entry, i) => {
      const time = new Date(entry.timestamp).toLocaleString();
      const skills = entry.skills.map((s) => `${s.name} (${s.score})`).join(', ');
      return [
        `### Run ${i + 1} - ${time}`,
        `- **Mode:** ${entry.mode}`,
        `- **Environment:** ${entry.environment}`,
        `- **Error:** ${entry.errorSample.substring(0, 100)}${entry.errorSample.length > 100 ? '...' : ''}`,
        `- **Skills:** ${skills}`,
        '',
      ];
    }).flat(),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}
