/**
 * CI annotations helpers with runtime-aware emitter adapters.
 */

const LOCATION_PATTERNS = [
  // Python: File "app.py", line 42
  { regex: /File "(.+?)", line (\d+)/i, file: 1, line: 2 },
  // JS/TS: at foo (path/file.js:12:34)
  { regex: /\((.+?):(\d+):(\d+)\)/, file: 1, line: 2, col: 3 },
  // JS/TS: path/file.js:12:34
  { regex: /(^|\s)([^\s]+\.(?:js|ts|jsx|tsx)):(\d+):(\d+)/, file: 2, line: 3, col: 4 },
  // Go: path/file.go:12
  { regex: /(^|\s)([^\s]+\.go):(\d+)/, file: 2, line: 3 },
  // Rust: --> src/main.rs:12:8
  { regex: /--> (.+?):(\d+):(\d+)/, file: 1, line: 2, col: 3 },
  // Java: (Foo.java:123)
  { regex: /\(([^()]+\.java):(\d+)\)/, file: 1, line: 2 },
  // C/C++: file.c:123
  { regex: /(^|\s)([^\s]+\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)/, file: 2, line: 3 },
];

const CI_PROVIDER_ALIASES = {
  auto: 'auto',
  none: 'none',
  github: 'github',
  'github-actions': 'github',
  gha: 'github',
  gitlab: 'gitlab',
  'gitlab-ci': 'gitlab',
  azure: 'azure',
  'azure-pipelines': 'azure',
  azurepipelines: 'azure',
  teamcity: 'teamcity',
  circleci: 'circleci',
  jenkins: 'jenkins',
  buildkite: 'buildkite',
  travis: 'travis',
  bitbucket: 'bitbucket',
  generic: 'generic',
};

const CI_PROVIDER_META = {
  none: {
    key: 'none',
    label: 'Local / no CI',
    emitter: 'plain',
  },
  github: {
    key: 'github',
    label: 'GitHub Actions',
    emitter: 'github',
  },
  gitlab: {
    key: 'gitlab',
    label: 'GitLab CI',
    emitter: 'gitlab',
  },
  azure: {
    key: 'azure',
    label: 'Azure Pipelines',
    emitter: 'azure',
  },
  teamcity: {
    key: 'teamcity',
    label: 'TeamCity',
    emitter: 'teamcity',
  },
  circleci: {
    key: 'circleci',
    label: 'CircleCI',
    emitter: 'plain',
  },
  jenkins: {
    key: 'jenkins',
    label: 'Jenkins',
    emitter: 'plain',
  },
  buildkite: {
    key: 'buildkite',
    label: 'Buildkite',
    emitter: 'plain',
  },
  travis: {
    key: 'travis',
    label: 'Travis CI',
    emitter: 'plain',
  },
  bitbucket: {
    key: 'bitbucket',
    label: 'Bitbucket Pipelines',
    emitter: 'plain',
  },
  generic: {
    key: 'generic',
    label: 'Generic CI',
    emitter: 'plain',
  },
};

/**
 * Extract a file/line/col location from an error text.
 * @param {string} text
 * @returns {{ file?: string, line?: number, col?: number }}
 */
export function extractLocation(text) {
  for (const pattern of LOCATION_PATTERNS) {
    const match = text.match(pattern.regex);
    if (!match) continue;

    const file = (match[pattern.file] || '').trim();
    const line = Number(match[pattern.line]);
    const col = pattern.col ? Number(match[pattern.col]) : undefined;
    if (file && Number.isFinite(line)) {
      return { file, line, col: Number.isFinite(col) ? col : undefined };
    }
  }

  return {};
}

/**
 * Encode GitHub Actions workflow command text.
 * @param {string} value
 * @returns {string}
 */
export function encodeGhValue(value) {
  return String(value || '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

function encodeAzureValue(value) {
  return String(value || '')
    .replace(/;/g, '%3B')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
    .replace(/\]/g, '%5D');
}

function encodeTeamCityValue(value) {
  return String(value || '')
    .replace(/\|/g, '||')
    .replace(/'/g, "|'")
    .replace(/\n/g, '|n')
    .replace(/\r/g, '|r')
    .replace(/\[/g, '|[')
    .replace(/\]/g, '|]');
}

function normalizeLevel(value) {
  const raw = String(value || 'error').toLowerCase();
  if (raw === 'warning' || raw === 'warn') return 'warning';
  if (raw === 'notice' || raw === 'info') return 'notice';
  return 'error';
}

function normalizeCiProvider(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return 'auto';
  return CI_PROVIDER_ALIASES[raw] || 'auto';
}

function boolFromEnv(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return false;
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function detectByEnv(env = process.env) {
  if (String(env.GITHUB_ACTIONS || '').toLowerCase() === 'true') return { provider: 'github', reason: 'github-actions' };
  if (String(env.GITLAB_CI || '').toLowerCase() === 'true') return { provider: 'gitlab', reason: 'gitlab-ci' };
  if (String(env.TF_BUILD || '').toLowerCase() === 'true' || env.AZURE_HTTP_USER_AGENT) {
    return { provider: 'azure', reason: 'azure-pipelines' };
  }
  if (env.TEAMCITY_VERSION) return { provider: 'teamcity', reason: 'teamcity' };
  if (String(env.CIRCLECI || '').toLowerCase() === 'true') return { provider: 'circleci', reason: 'circleci' };
  if (env.JENKINS_URL || env.JENKINS_HOME) return { provider: 'jenkins', reason: 'jenkins' };
  if (String(env.BUILDKITE || '').toLowerCase() === 'true' || env.BUILDKITE_BUILD_ID) return { provider: 'buildkite', reason: 'buildkite' };
  if (String(env.TRAVIS || '').toLowerCase() === 'true') return { provider: 'travis', reason: 'travis' };
  if (env.BITBUCKET_BUILD_NUMBER || env.BITBUCKET_COMMIT) return { provider: 'bitbucket', reason: 'bitbucket' };
  if (boolFromEnv(env.CI)) return { provider: 'generic', reason: 'ci-env' };
  return { provider: 'none', reason: 'not-detected' };
}

/**
 * Detect CI runtime platform.
 * @param {object} [options]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @param {string} [options.requestedProvider]
 * @returns {{requested: string, resolved: string, reason: string, isCi: boolean, label: string, emitter: string}}
 */
export function detectCiRuntime({ env = process.env, requestedProvider = 'auto' } = {}) {
  const requested = normalizeCiProvider(requestedProvider);

  if (requested !== 'auto' && requested !== 'none') {
    const forced = CI_PROVIDER_META[requested] || CI_PROVIDER_META.generic;
    return {
      requested,
      resolved: forced.key,
      reason: 'explicit',
      isCi: true,
      label: forced.label,
      emitter: forced.emitter,
    };
  }

  if (requested === 'none') {
    return {
      requested,
      resolved: 'none',
      reason: 'explicit-none',
      isCi: false,
      label: CI_PROVIDER_META.none.label,
      emitter: CI_PROVIDER_META.none.emitter,
    };
  }

  const override = normalizeCiProvider(env.ERRPILOT_CI_PROVIDER || '');
  if (override && override !== 'auto' && override !== 'none') {
    const meta = CI_PROVIDER_META[override] || CI_PROVIDER_META.generic;
    return {
      requested,
      resolved: meta.key,
      reason: 'env-override',
      isCi: true,
      label: meta.label,
      emitter: meta.emitter,
    };
  }

  const detected = detectByEnv(env);
  const meta = CI_PROVIDER_META[detected.provider] || CI_PROVIDER_META.generic;
  return {
    requested,
    resolved: meta.key,
    reason: detected.reason,
    isCi: meta.key !== 'none',
    label: meta.label,
    emitter: meta.emitter,
  };
}

/**
 * Resolve whether CI annotations should be emitted, and which provider emitter to use.
 * @param {object} [options]
 * @param {boolean} [options.enabled]
 * @param {string} [options.requestedProvider]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @returns {{enabled: boolean, provider: string, runtime: {requested: string, resolved: string, reason: string, isCi: boolean, label: string, emitter: string}}}
 */
export function resolveCiAdapter({ enabled = false, requestedProvider = 'auto', env = process.env } = {}) {
  const runtime = detectCiRuntime({ env, requestedProvider });
  const shouldEmit = Boolean(enabled || runtime.isCi);
  let provider = runtime.resolved;

  if (provider === 'none' && shouldEmit) {
    const requested = normalizeCiProvider(requestedProvider);
    provider = requested !== 'auto' && requested !== 'none' ? requested : 'github';
  }

  return { enabled: shouldEmit, provider, runtime };
}

function buildGithubAnnotation({ level, message, file, line, col }) {
  const props = [];
  if (file) props.push(`file=${encodeGhValue(file)}`);
  if (line) props.push(`line=${line}`);
  if (col) props.push(`col=${col}`);
  const propsPart = props.length ? ` ${props.join(',')}` : '';
  return `::${level}${propsPart}::${encodeGhValue(message)}`;
}

function buildAzureAnnotation({ level, message, file, line, col }) {
  const mapped = level === 'notice' ? 'warning' : level;
  const props = [];
  if (file) props.push(`sourcepath=${encodeAzureValue(file)}`);
  if (line) props.push(`linenumber=${line}`);
  if (col) props.push(`columnnumber=${col}`);
  const prefix = `##vso[task.logissue type=${mapped};${props.length ? `${props.join(';')};` : ''}]`;
  return `${prefix}${encodeAzureValue(message)}`;
}

function buildGitlabAnnotation({ level, message, file, line, col }) {
  const lvl = level === 'notice' ? 'info' : level;
  const where = [file, line, col].filter((item) => item !== undefined && item !== null && item !== '').join(':');
  const scope = where ? `${where}: ` : '';
  return `[errpilot][${lvl}] ${scope}${String(message || '').replace(/\s+/g, ' ').trim()}`;
}

function buildTeamCityAnnotation({ level, message, file, line, col }) {
  const status = level === 'error' ? 'ERROR' : level === 'warning' ? 'WARNING' : 'NORMAL';
  const location = [file, line, col].filter((item) => item !== undefined && item !== null && item !== '').join(':');
  const withLocation = location ? `${message} (${location})` : message;
  return `##teamcity[message text='${encodeTeamCityValue(withLocation)}' status='${status}']`;
}

function buildPlainAnnotation({ level, message, file, line, col, provider }) {
  const where = [file, line, col].filter((item) => item !== undefined && item !== null && item !== '').join(':');
  const scope = where ? `${where}: ` : '';
  return `[errpilot][${provider}][${level}] ${scope}${String(message || '').replace(/\s+/g, ' ').trim()}`;
}

/**
 * Build a CI annotation line for the requested/detected provider.
 * @param {object} options
 * @param {'error'|'warning'|'notice'} options.level
 * @param {string} options.message
 * @param {string} [options.file]
 * @param {number} [options.line]
 * @param {number} [options.col]
 * @param {string} [options.provider]
 * @returns {string}
 */
export function buildAnnotation({ level, message, file, line, col, provider = 'github' }) {
  const normalizedLevel = normalizeLevel(level);
  let resolvedProvider = normalizeCiProvider(provider);
  if (resolvedProvider === 'auto' || resolvedProvider === 'none') resolvedProvider = 'github';
  const payload = { level: normalizedLevel, message: String(message || ''), file, line, col, provider: resolvedProvider };

  if (resolvedProvider === 'github') return buildGithubAnnotation(payload);
  if (resolvedProvider === 'azure') return buildAzureAnnotation(payload);
  if (resolvedProvider === 'gitlab') return buildGitlabAnnotation(payload);
  if (resolvedProvider === 'teamcity') return buildTeamCityAnnotation(payload);

  return buildPlainAnnotation(payload);
}

export function buildCiRuntimeStatusLine(runtime = detectCiRuntime()) {
  if (!runtime || runtime.resolved === 'none') return 'CI runtime: local (not detected)';
  return `CI runtime: ${runtime.label} (${runtime.resolved}, ${runtime.reason})`;
}
