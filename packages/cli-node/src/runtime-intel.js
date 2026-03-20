function toFiniteNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round(value, digits = 4) {
  const base = 10 ** digits;
  return Math.round((Number(value) || 0) * base) / base;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function severityWeight(severity = '') {
  const key = String(severity || 'warning').toLowerCase();
  if (key === 'critical') return 1;
  if (key === 'error') return 0.7;
  return 0.25;
}

function severityMultiplier(severity = '') {
  const key = String(severity || 'warning').toLowerCase();
  if (key === 'critical') return 2.8;
  if (key === 'error') return 1.8;
  return 1;
}

export function computeRuntimeSloSignal(events = [], {
  target = 99.9,
  windowHours = 24,
  now = Date.now(),
} = {}) {
  const normalizedTarget = clamp(toFiniteNumber(target, 99.9), 50, 99.999);
  const normalizedWindow = Math.max(1, Math.floor(toFiniteNumber(windowHours, 24)));
  const windowMs = normalizedWindow * 60 * 60 * 1000;
  const cutoff = Number(now) - windowMs;

  const sourceEvents = Array.isArray(events) ? events : [];
  const scoped = sourceEvents.filter((event) => {
    const ts = Date.parse(String(event?.ts || ''));
    return Number.isFinite(ts) ? ts >= cutoff : true;
  });

  const sampleSize = scoped.length;
  const incidentScore = round(scoped.reduce((acc, event) => acc + severityWeight(event?.severity), 0), 4);
  const incidentRate = sampleSize > 0 ? round(incidentScore / sampleSize, 6) : 0;
  const errorBudget = round(Math.max(0.00001, 1 - (normalizedTarget / 100)), 6);
  const burnRate = errorBudget > 0 ? round(incidentRate / errorBudget, 4) : 0;
  const status = sampleSize === 0
    ? 'unknown'
    : burnRate >= 1.5
      ? 'critical'
      : burnRate >= 0.8
        ? 'warning'
        : 'healthy';

  return {
    targetPct: round(normalizedTarget, 3),
    windowHours: normalizedWindow,
    sampleSize,
    incidentScore,
    incidentRate,
    errorBudgetPct: round(100 - normalizedTarget, 3),
    burnRate,
    status,
    lastTs: scoped[scoped.length - 1]?.ts || '',
  };
}

export function computeIncidentImpactScore({
  occurrences = 0,
  highestSeverity = 'warning',
  spikes = [],
  blastRadius = {},
} = {}) {
  const base = Math.max(0, Number(occurrences) || 0) * severityMultiplier(highestSeverity);
  const spikeLoad = Array.isArray(spikes)
    ? spikes.reduce((acc, item) => acc + Math.max(0, (Number(item?.count) || 0) - 1), 0) * 0.6
    : 0;
  const sourceCount = Number(blastRadius?.sources) || 0;
  const fileCount = Number(blastRadius?.files) || 0;
  const blastLoad = (sourceCount * 0.9) + (fileCount * 0.7);
  const score = round(base + spikeLoad + blastLoad, 2);
  const level = score >= 18 ? 'high' : score >= 8 ? 'medium' : 'low';
  return { score, level };
}

export function buildMemoryRecommendations({
  query = '',
  hits = [],
  stats = {},
} = {}) {
  const out = [];
  const total = Number(stats?.total) || 0;
  const accepted = Number(stats?.accepted) || 0;
  const rejected = Number(stats?.rejected) || 0;
  const acceptanceRate = total > 0 ? accepted / total : 0;
  const top = Array.isArray(hits) && hits.length ? hits[0] : null;

  if (!top) {
    out.push('No close memory matches yet. Record accepted/rejected outcomes to bootstrap team memory quality.');
  }
  if (total < 5) {
    out.push('Memory corpus is sparse. Capture at least 5 outcome-tagged fixes to improve recommendation confidence.');
  }
  if (acceptanceRate < 0.6 && total >= 5) {
    out.push('Acceptance rate is below 60%. Tighten patch scope and validations before recording fixes as accepted.');
  }
  if (rejected > accepted && total >= 6) {
    out.push('Rejected fixes are dominating. Prioritize runbook-backed fixes and add incident reproduction tests first.');
  }
  if (top && Number(top.score) >= 0.55 && top.outcome === 'accepted') {
    out.push(`Top accepted pattern is a strong match (score=${Number(top.score).toFixed(2)}). Reuse it with minimal adaptation.`);
  }
  if (top && Number(top.score) >= 0.55 && top.outcome === 'rejected') {
    out.push(`Top match was rejected previously (score=${Number(top.score).toFixed(2)}). Avoid direct reuse and re-triage root cause.`);
  }
  if (query && !out.length) {
    out.push('Memory is healthy, but this query is ambiguous. Narrow the error signature for sharper matches.');
  }
  return out.slice(0, 4);
}
