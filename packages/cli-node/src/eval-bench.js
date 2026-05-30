import { mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeErrorDetailed, analyzeFixDetailed } from './engine.js';

const DEFAULT_PROFILE_LIMITS = {
  quick: 12,
  standard: 50,
  exhaustive: 0,
};

function normalizeMode(value = 'analyze') {
  return String(value || '').toLowerCase() === 'fix' ? 'fix' : 'analyze';
}

function normalizeEnvironment(value = 'auto') {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'dev' || raw === 'prod' || raw === 'auto') return raw;
  return 'auto';
}

function normalizeProfile(value = 'standard') {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'quick' || raw === 'standard' || raw === 'exhaustive') return raw;
  return 'standard';
}

function inferEvalEnvironment({ requestedEnvironment = 'auto', corpus = [] } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }

  const envSignals = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ]
    .map((item) => String(item || '').toLowerCase())
    .filter(Boolean);

  if (envSignals.some((item) => item === 'prod' || item === 'production')) {
    return { requested: 'auto', resolved: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { requested: 'auto', resolved: 'prod', reason: 'runtime-platform' };
  }

  const joinedCorpus = Array.isArray(corpus)
    ? corpus.map((item) => `${item?.input || ''} ${item?.error || ''}`).join('\n').toLowerCase()
    : '';
  if (/(incident|outage|production|customer impact|sev[0-9]|pagerduty|sentry)/i.test(joinedCorpus)) {
    return { requested: 'auto', resolved: 'prod', reason: 'corpus-signals' };
  }

  return { requested: 'auto', resolved: 'dev', reason: 'default-dev' };
}

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function sanitizeStringArray(value) {
  return toArray(value)
    .map((item) => String(item || '').trim())
    .filter(Boolean);
}

function parseCorpusShape(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.cases)) return parsed.cases;
  throw new Error('Eval corpus must be a JSON array or an object with a cases array.');
}

function normalizeCase(item, index) {
  const row = item && typeof item === 'object' ? item : {};
  const input = String(row.input || row.error || '').trim();
  if (!input) {
    throw new Error(`Eval corpus case #${index + 1} is missing input/error text.`);
  }
  const expectContains = sanitizeStringArray(row.expectContains);
  const expectNotContains = sanitizeStringArray(row.expectNotContains);
  const minScore = Number.isFinite(Number(row.minScore)) ? Math.max(0, Math.min(1, Number(row.minScore))) : 0.75;
  const weight = Number.isFinite(Number(row.weight)) ? Math.max(0.1, Number(row.weight)) : 1;
  const id = String(row.id || `case-${index + 1}`);
  return {
    id,
    input,
    expectContains,
    expectNotContains,
    minScore,
    weight,
  };
}

function loadCorpus(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in corpus file: ${filePath}`);
  }
  const source = parseCorpusShape(parsed);
  return source.map((item, index) => normalizeCase(item, index));
}

function scoreCase(output, { expectContains = [], expectNotContains = [] } = {}) {
  const lower = String(output || '').toLowerCase();

  const containsHits = [];
  const containsMisses = [];
  for (const token of expectContains) {
    const key = String(token || '').toLowerCase();
    if (!key) continue;
    if (lower.includes(key)) containsHits.push(token);
    else containsMisses.push(token);
  }

  const unexpectedHits = [];
  const avoided = [];
  for (const token of expectNotContains) {
    const key = String(token || '').toLowerCase();
    if (!key) continue;
    if (lower.includes(key)) unexpectedHits.push(token);
    else avoided.push(token);
  }

  const containsScore = expectContains.length ? (containsHits.length / expectContains.length) : 1;
  const notContainsScore = expectNotContains.length ? (avoided.length / expectNotContains.length) : 1;
  const blended = (containsScore * 0.75) + (notContainsScore * 0.25);

  return {
    score: Number(blended.toFixed(4)),
    containsHits,
    containsMisses,
    unexpectedHits,
    containsScore: Number(containsScore.toFixed(4)),
    notContainsScore: Number(notContainsScore.toFixed(4)),
  };
}

function trimCasesForProfile(cases, profile) {
  const limit = DEFAULT_PROFILE_LIMITS[profile] ?? DEFAULT_PROFILE_LIMITS.standard;
  if (!limit || limit <= 0) return cases;
  return cases.slice(0, limit);
}

function stripControlOptions(options = {}) {
  const next = { ...(options || {}) };
  delete next.mode;
  delete next.profile;
  delete next.environment;
  delete next.env;
  delete next.variant;
  delete next.json;
  delete next.persist;
  delete next.out;
  delete next.report;
  delete next.list;
  delete next.last;
  delete next.timestamp;
  delete next.limit;
  return next;
}

function safeReportId(ts = new Date().toISOString()) {
  return String(ts || new Date().toISOString()).replace(/[.:]/g, '-');
}

function resolveReportsDir(rootDir = process.cwd()) {
  return path.resolve(rootDir, '.errpilot', 'eval-reports');
}

function parseReportTimestamp(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return 0;
  const asDate = Date.parse(raw);
  if (Number.isFinite(asDate)) return asDate;
  const safeIso = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z?$/);
  if (safeIso) {
    return Date.UTC(
      Number(safeIso[1]),
      Number(safeIso[2]) - 1,
      Number(safeIso[3]),
      Number(safeIso[4]),
      Number(safeIso[5]),
      Number(safeIso[6]),
      Number(safeIso[7]),
    );
  }
  return 0;
}

export function parseVariantSpec(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return { name: 'default', options: {} };

  const eqIdx = raw.indexOf('=');
  const namePart = eqIdx >= 0 ? raw.slice(0, eqIdx) : '';
  const spec = String(eqIdx >= 0 ? raw.slice(eqIdx + 1) : raw).trim();
  const sep = spec.indexOf(':');
  const provider = sep >= 0 ? spec.slice(0, sep).trim() : spec;
  const model = sep >= 0 ? spec.slice(sep + 1).trim() : '';

  const label = String(namePart || '').trim() || [provider, model].filter(Boolean).join(':') || raw;
  return {
    name: label,
    options: {
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
    },
  };
}

export async function runEvalBench({
  corpusFile,
  mode = 'analyze',
  options = {},
  variants = [],
  profile = 'standard',
  environment = 'auto',
  rootDir = process.cwd(),
  persist = true,
  reportFile = '',
  analyzeFn = analyzeErrorDetailed,
  fixFn = analyzeFixDetailed,
} = {}) {
  const startedAt = new Date();
  const normalizedMode = normalizeMode(mode);
  const normalizedProfile = normalizeProfile(profile);
  const allCases = loadCorpus(corpusFile);
  const envInfo = inferEvalEnvironment({ requestedEnvironment: environment, corpus: allCases });
  const corpus = trimCasesForProfile(allCases, normalizedProfile);
  const testVariants = variants.length ? variants : [{ name: 'default', options: {} }];
  const variantResults = [];
  const baseOptions = stripControlOptions(options);

  for (const variant of testVariants) {
    const variantStarted = Date.now();
    const runs = [];

    for (const item of corpus) {
      const mergedOptions = {
        ...baseOptions,
        ...(variant.options || {}),
      };
      let result;
      try {
        result = normalizedMode === 'fix'
          ? await fixFn(item.input, mergedOptions)
          : await analyzeFn(item.input, mergedOptions);
      } catch (err) {
        result = { raw: '', error: String(err?.message || err) };
      }
      const output = result && typeof result === 'object' ? String(result.raw || '') : '';
      const scoring = scoreCase(output, item);
      const pass = scoring.score >= item.minScore;
      runs.push({
        id: item.id,
        score: Number(scoring.score.toFixed(3)),
        minScore: item.minScore,
        pass,
        weight: item.weight,
        expected: item.expectContains,
        expectedAbsent: item.expectNotContains,
        hits: scoring.containsHits,
        misses: scoring.containsMisses,
        unexpectedHits: scoring.unexpectedHits,
      });
    }

    const totalWeight = runs.reduce((sum, run) => sum + (Number(run.weight) || 1), 0) || 1;
    const weightedScore = runs.reduce((sum, run) => sum + (run.score * (Number(run.weight) || 1)), 0) / totalWeight;
    const passRate = runs.length ? (runs.filter((run) => run.pass).length / runs.length) : 0;

    variantResults.push({
      name: variant.name || 'variant',
      score: Number(weightedScore.toFixed(3)),
      passRate: Number(passRate.toFixed(3)),
      durationMs: Date.now() - variantStarted,
      runs,
    });
  }

  variantResults.sort((a, b) => (b.score - a.score) || (b.passRate - a.passRate));

  const finishedAt = new Date();
  const report = {
    mode: normalizedMode,
    profile: normalizedProfile,
    corpusFile: path.resolve(corpusFile),
    corpusSize: allCases.length,
    executedCases: corpus.length,
    environment: envInfo,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    variants: variantResults,
    winner: variantResults[0] || null,
    reportPath: '',
    reportId: '',
  };

  if (persist || reportFile) {
    const reportId = safeReportId(startedAt.toISOString());
    const outFile = saveEvalReport(report, {
      rootDir,
      reportId,
      outFile: reportFile,
    });
    report.reportPath = outFile;
    report.reportId = path.basename(outFile, '.json');
  }

  return report;
}

export function saveEvalReport(report, { rootDir = process.cwd(), reportId = '', outFile = '' } = {}) {
  const safeId = reportId || safeReportId(new Date().toISOString());
  const filePath = outFile
    ? path.resolve(outFile)
    : path.join(resolveReportsDir(rootDir), `${safeId}.json`);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return filePath;
}

export function listEvalReports({ rootDir = process.cwd(), limit = 20 } = {}) {
  const dir = resolveReportsDir(rootDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const fullPath = path.join(dir, name);
      let data = {};
      try {
        data = JSON.parse(readFileSync(fullPath, 'utf8'));
      } catch {
        data = {};
      }
      return {
        id: path.basename(name, '.json'),
        path: fullPath,
        mode: data.mode || 'analyze',
        profile: data.profile || 'standard',
        score: Number(data?.winner?.score || 0),
        passRate: Number(data?.winner?.passRate || 0),
        createdAt: data.startedAt || '',
      };
    })
    .sort((a, b) => parseReportTimestamp(b.createdAt || b.id) - parseReportTimestamp(a.createdAt || a.id))
    .slice(0, Math.max(1, Number(limit) || 20));
}

export function loadEvalReport({ rootDir = process.cwd(), timestamp = '', last = false } = {}) {
  const reports = listEvalReports({ rootDir, limit: 200 });
  if (!reports.length) {
    throw new Error('No eval reports found. Run eval bench first.');
  }

  let target = reports[0];
  if (!last && timestamp) {
    const want = String(timestamp || '').replace(/\.json$/i, '');
    const found = reports.find((item) => item.id === want);
    if (!found) {
      throw new Error(`Eval report not found for timestamp/id: ${timestamp}`);
    }
    target = found;
  }

  let payload;
  try {
    payload = JSON.parse(readFileSync(target.path, 'utf8'));
  } catch {
    throw new Error(`Invalid JSON in eval report: ${target.path}`);
  }
  payload.reportPath = target.path;
  payload.reportId = target.id;
  return payload;
}
