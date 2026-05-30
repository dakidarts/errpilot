import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateAndNormalizeProviderResponse } from './provider-contract.js';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'triage-history.json');
const MAX_HISTORY_ENTRIES = 1000;

const LANE_DEFINITIONS = {
  root_cause: {
    title: 'Root Cause Lane',
    prompt: 'Identify likely root cause(s), strongest evidence, and deterministic reproduction checks.',
  },
  fix_plan: {
    title: 'Fix Plan Lane',
    prompt: 'Propose a minimal-risk fix plan with ordered implementation steps and quick verification.',
  },
  risk_review: {
    title: 'Risk Review Lane',
    prompt: 'Assess regression/security risk and mandatory pre/post-change safeguards.',
  },
  validation_gates: {
    title: 'Validation Gates Lane',
    prompt: 'Define concrete validation gates (syntax/lint/tests/runtime checks) before and after applying changes.',
  },
  rollout_strategy: {
    title: 'Rollout Strategy Lane',
    prompt: 'Define staged rollout, rollback triggers, and operational handoff notes for safe deployment.',
  },
  observability_checks: {
    title: 'Observability Lane',
    prompt: 'Specify logs/metrics/traces/alerts to confirm mitigation and prevent recurrence.',
  },
};

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_TRIAGE_HISTORY_FILE || '').trim();
  return override ? path.resolve(override) : DEFAULT_HISTORY_FILE;
}

function emptyHistory() {
  return { events: [] };
}

function readHistory() {
  const file = resolveHistoryFile();
  if (!existsSync(file)) return emptyHistory();
  try {
    const raw = readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.events)) return emptyHistory();
    return parsed;
  } catch {
    return emptyHistory();
  }
}

function writeHistory(history) {
  try {
    const file = resolveHistoryFile();
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(history, null, 2), 'utf8');
  } catch {
    // best-effort only
  }
}

function parseTs(value) {
  const ts = Date.parse(String(value || '').trim());
  return Number.isFinite(ts) ? ts : 0;
}

function normalizeEnvironment(value) {
  return value === 'auto' || value === 'dev' || value === 'prod' ? value : 'auto';
}

function normalizeProfile(value) {
  return value === 'auto' || value === 'lean' || value === 'standard' || value === 'deep' ? value : 'auto';
}

function inferEnvironmentFromSignals(errorText = '') {
  const text = String(errorText || '').toLowerCase();
  if (/(production|outage|incident|sev\d|pagerduty|on-?call|customer impact|5xx|slo|rollback|degraded|latency)/.test(text)) {
    return { environment: 'prod', reason: 'runtime-signals' };
  }
  const envVars = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ].filter(Boolean).map((item) => String(item).toLowerCase());
  if (envVars.some((item) => item === 'production' || item === 'prod')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }
  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }
  return { environment: 'dev', reason: 'default-dev' };
}

export function inferTriageEnvironment({ requestedEnvironment = 'auto', errorText = '' } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const inferred = inferEnvironmentFromSignals(errorText);
  return { requested: 'auto', resolved: inferred.environment, reason: inferred.reason };
}

export function inferTriageProfile({
  requestedProfile = 'auto',
  mode = 'analyze',
  environment = 'dev',
  errorText = '',
} = {}) {
  const requested = normalizeProfile(requestedProfile);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const text = String(errorText || '').toLowerCase();
  if (environment === 'prod') {
    return { requested: 'auto', resolved: 'deep', reason: 'prod-default' };
  }
  if (mode === 'fix' && /(incident|rollback|outage|sev\d|production)/.test(text)) {
    return { requested: 'auto', resolved: 'deep', reason: 'runtime-signals' };
  }
  if (/(syntaxerror|compilation|compile failed|cannot find module)/.test(text)) {
    return { requested: 'auto', resolved: 'lean', reason: 'fast-fail' };
  }
  return { requested: 'auto', resolved: 'standard', reason: 'default-standard' };
}

function buildLanePlan({ mode = 'analyze', environment = 'dev', profile = 'standard' } = {}) {
  const lanes = profile === 'lean'
    ? ['root_cause', 'fix_plan']
    : ['root_cause', 'fix_plan', 'risk_review'];
  if (profile === 'deep' || environment === 'prod') lanes.push('validation_gates');
  if (profile === 'deep' || (environment === 'prod' && mode === 'fix')) lanes.push('rollout_strategy');
  if (profile === 'deep') lanes.push('observability_checks');
  return Array.from(new Set(lanes)).filter((lane) => LANE_DEFINITIONS[lane]);
}

function buildLanePrompt({
  lane,
  errorText,
  detection,
  context,
  mode,
  environment,
  profile,
}) {
  const laneSpec = LANE_DEFINITIONS[lane] || LANE_DEFINITIONS.root_cause;
  const modeHint = mode === 'fix'
    ? 'Output should prioritize patch-ready decisions and validation strategy.'
    : 'Output should prioritize diagnostic clarity and next debugging actions.';
  const envHint = environment === 'prod'
    ? 'Assume production impact; prioritize safety, containment, and rollback readiness.'
    : 'Assume development workflow; prioritize deterministic repro and narrow scope.';

  return {
    system: 'You are an expert software incident triage agent. Be concise and evidence-based.',
    user: [
      `Lane: ${laneSpec.title} (${lane})`,
      laneSpec.prompt,
      `Profile: ${profile}`,
      `Environment: ${environment}`,
      modeHint,
      envHint,
      detection?.language && detection.language !== 'unknown' ? `Language: ${detection.language}` : 'Language: unknown',
      detection?.framework ? `Framework: ${detection.framework}` : '',
      '',
      'Error log:',
      errorText,
      context ? `\nAdditional context:\n${context}` : '',
      '\nReturn sections: Findings, Evidence, Actions.',
    ].filter(Boolean).join('\n'),
  };
}

function buildConsensusPrompt({ errorText, laneOutputs, mode, environment, profile }) {
  const modeInstruction = mode === 'fix'
    ? 'Return a final consensus fix response in executable/fix-ready format with tests and rollback notes.'
    : 'Return a final consensus analysis with clear root cause and next action list.';
  const laneSections = Object.entries(laneOutputs)
    .map(([lane, output]) => {
      const laneTitle = LANE_DEFINITIONS[lane]?.title || lane;
      return `${laneTitle}:\n${output || '(missing)'}`;
    })
    .join('\n\n');

  return {
    system: 'You merge multiple expert lanes into a single consensus report.',
    user: [
      modeInstruction,
      `Environment: ${environment}`,
      `Profile: ${profile}`,
      '',
      'Error log:',
      errorText,
      '',
      'Lane outputs:',
      laneSections,
      '',
      'Include: consensus, rationale, and confidence notes.',
    ].join('\n'),
  };
}

function summarizeEvents(events = []) {
  const total = events.length;
  const withFailures = events.filter((event) => Number(event.failedLanes || 0) > 0).length;
  const laneCount = events.reduce((acc, event) => acc + (Number(event.laneCount) || 0), 0);
  const failedLanes = events.reduce((acc, event) => acc + (Number(event.failedLanes) || 0), 0);
  return {
    total,
    withFailures,
    laneCount,
    failedLanes,
    laneFailureRate: laneCount > 0 ? Number((failedLanes / laneCount).toFixed(3)) : 0,
  };
}

function buildBreakdown(events = [], key = 'provider') {
  const buckets = new Map();
  for (const event of events) {
    const name = String(event[key] || 'unknown');
    const bucket = buckets.get(name) || { total: 0, failedLanes: 0, laneCount: 0 };
    bucket.total += 1;
    bucket.failedLanes += Number(event.failedLanes || 0);
    bucket.laneCount += Number(event.laneCount || 0);
    buckets.set(name, bucket);
  }
  const out = {};
  for (const [name, bucket] of buckets.entries()) {
    out[name] = {
      total: bucket.total,
      failedLanes: bucket.failedLanes,
      laneCount: bucket.laneCount,
      laneFailureRate: bucket.laneCount > 0 ? Number((bucket.failedLanes / bucket.laneCount).toFixed(3)) : 0,
    };
  }
  return out;
}

function topBreakdown(breakdown = {}, top = 5) {
  return Object.entries(breakdown)
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => (b.total - a.total) || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, Number(top) || 5));
}

function matchEvent(event, filters = {}) {
  const keys = ['mode', 'environment', 'profile', 'provider', 'model'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(event[key] || '') !== expected) return false;
  }
  return true;
}

function recordTriageEvent(event = {}) {
  const history = readHistory();
  const next = {
    ts: event.ts ? new Date(event.ts).toISOString() : new Date().toISOString(),
    mode: String(event.mode || 'analyze'),
    environment: String(event.environment || 'dev'),
    profile: String(event.profile || 'standard'),
    provider: String(event.provider || 'unknown'),
    model: String(event.model || 'unknown'),
    laneCount: Number(event.laneCount || 0),
    failedLanes: Number(event.failedLanes || 0),
    latencyMs: Number(event.latencyMs || 0),
    consensusChars: Number(event.consensusChars || 0),
    laneNames: Array.isArray(event.laneNames) ? event.laneNames.map((item) => String(item)) : [],
    status: event.status === 'partial' ? 'partial' : 'ok',
  };
  history.events.push(next);
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
  return next;
}

export function listTriageEvents({
  limit = 50,
  mode = '',
  environment = '',
  profile = '',
  provider = '',
  model = '',
} = {}) {
  const history = readHistory();
  return history.events
    .filter((event) => matchEvent(event, { mode, environment, profile, provider, model }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getTriageObservability({
  top = 5,
  recent = 20,
  mode = '',
  environment = '',
  profile = '',
  provider = '',
  model = '',
} = {}) {
  const events = readHistory().events.filter((event) => matchEvent(event, { mode, environment, profile, provider, model }));
  const byMode = buildBreakdown(events, 'mode');
  const byEnvironment = buildBreakdown(events, 'environment');
  const byProfile = buildBreakdown(events, 'profile');
  const byProvider = buildBreakdown(events, 'provider');
  const byModel = buildBreakdown(events, 'model');
  const summary = summarizeEvents(events);

  const latestTs = events.reduce((acc, event) => Math.max(acc, parseTs(event.ts)), 0);
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      mode: mode || '',
      environment: environment || '',
      profile: profile || '',
      provider: provider || '',
      model: model || '',
    },
    summary: {
      ...summary,
      modes: Object.keys(byMode).length,
      environments: Object.keys(byEnvironment).length,
      profiles: Object.keys(byProfile).length,
      providers: Object.keys(byProvider).length,
      models: Object.keys(byModel).length,
      lastSeen: latestTs ? new Date(latestTs).toISOString() : '',
    },
    byMode,
    byEnvironment,
    byProfile,
    byProvider,
    byModel,
    topModes: topBreakdown(byMode, top),
    topProviders: topBreakdown(byProvider, top),
    topProfiles: topBreakdown(byProfile, top),
    recent: listTriageEvents({ limit: recent, mode, environment, profile, provider, model }),
  };
}

export function clearTriageHistory() {
  writeHistory(emptyHistory());
}

export async function runMultiAgentTriage({
  errorText,
  detection,
  context,
  mode = 'analyze',
  queryProvider,
  providerConfig,
  triageEnvironment = 'auto',
  triageProfile = 'auto',
  queryKwargs = {},
}) {
  const startedAt = Date.now();
  const env = inferTriageEnvironment({ requestedEnvironment: triageEnvironment, errorText });
  const profileMeta = inferTriageProfile({
    requestedProfile: triageProfile,
    mode: mode === 'fix' ? 'fix' : 'analyze',
    environment: env.resolved,
    errorText,
  });
  const lanes = buildLanePlan({
    mode: mode === 'fix' ? 'fix' : 'analyze',
    environment: env.resolved,
    profile: profileMeta.resolved,
  });

  const laneResults = await Promise.all(lanes.map(async (lane) => {
    try {
      const response = await queryProvider(providerConfig, buildLanePrompt({
        lane,
        errorText,
        detection,
        context,
        mode,
        environment: env.resolved,
        profile: profileMeta.resolved,
      }), queryKwargs);
      const normalized = validateAndNormalizeProviderResponse(response);
      return { lane, ok: true, text: normalized.text || '' };
    } catch (error) {
      return { lane, ok: false, text: '', error: error?.message || String(error) };
    }
  }));

  const laneOutputs = {};
  for (const laneResult of laneResults) {
    laneOutputs[laneResult.lane] = laneResult.ok
      ? laneResult.text
      : `Lane failed: ${laneResult.error}`;
  }

  let consensus = '';
  try {
    const consensusResponse = await queryProvider(providerConfig, buildConsensusPrompt({
      errorText,
      laneOutputs,
      mode,
      environment: env.resolved,
      profile: profileMeta.resolved,
    }), queryKwargs);
    const normalized = validateAndNormalizeProviderResponse(consensusResponse);
    consensus = normalized.text || '';
  } catch (error) {
    const summary = Object.entries(laneOutputs)
      .map(([lane, output]) => `- ${LANE_DEFINITIONS[lane]?.title || lane}: ${output || 'n/a'}`)
      .join('\n');
    consensus = [
      'Consensus fallback (model merge unavailable):',
      summary,
      `- Merge failure: ${error?.message || String(error)}`,
    ].join('\n');
  }

  const failed = laneResults.filter((laneResult) => !laneResult.ok).length;
  const stats = {
    laneCount: lanes.length,
    failedLanes: failed,
    mode: mode === 'fix' ? 'fix' : 'analyze',
    lanes,
    environment: env.resolved,
    requestedEnvironment: env.requested,
    environmentReason: env.reason,
    profile: profileMeta.resolved,
    requestedProfile: profileMeta.requested,
    profileReason: profileMeta.reason,
  };

  recordTriageEvent({
    mode: stats.mode,
    environment: stats.environment,
    profile: stats.profile,
    provider: providerConfig?.provider || 'unknown',
    model: providerConfig?.model || 'unknown',
    laneCount: stats.laneCount,
    failedLanes: stats.failedLanes,
    latencyMs: Date.now() - startedAt,
    consensusChars: consensus.length,
    laneNames: lanes,
    status: failed > 0 ? 'partial' : 'ok',
  });

  return {
    lanes: laneOutputs,
    consensus,
    stats,
  };
}
