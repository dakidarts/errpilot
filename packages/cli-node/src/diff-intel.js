function toInteger(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function parseHunkStartLine(header = '') {
  const match = String(header).match(/\+(\d+)(?:,\d+)?/);
  return match ? toInteger(match[1], 1) : 1;
}

function parseHunks(diffBody = '') {
  const lines = String(diffBody || '').split(/\r?\n|\r|\n/);
  const hunks = [];
  let currentFile = 'unknown';
  let current = null;

  for (const line of lines) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim() || currentFile;
      continue;
    }
    if (line.startsWith('@@')) {
      if (current) hunks.push(current);
      current = {
        filePath: currentFile || 'unknown',
        header: line,
        startLine: parseHunkStartLine(line),
        added: 0,
        removed: 0,
        lines: [],
      };
      continue;
    }
    if (!current) continue;
    current.lines.push(line);
    if (line.startsWith('+') && !line.startsWith('+++')) current.added += 1;
    if (line.startsWith('-') && !line.startsWith('---')) current.removed += 1;
  }
  if (current) hunks.push(current);
  return hunks;
}

function collectSignals(hunk) {
  const body = (hunk.lines || []).join('\n').toLowerCase();
  const signals = [];
  const totalChanges = (hunk.added || 0) + (hunk.removed || 0);
  if (totalChanges > 80) signals.push('very-large-change');
  else if (totalChanges > 40) signals.push('large-change');
  if (/(auth|token|password|secret|permission|role|policy|crypto|ssl|tls|oauth|jwt|apikey)/.test(body)) signals.push('security-surface');
  if (/(delete|drop|truncate|rm\s+-rf|migration|schema|destroy|removefromdb)/.test(body)) signals.push('destructive-data-op');
  if (/(try\s*\{|catch\s*\(|throw\s+new|panic\(|raise\s+[a-z_]+)/.test(body)) signals.push('error-path-change');
  if (/(process\.env|dotenv|config|feature[_-]?flag|timeout|retry|fallback|circuit)/.test(body)) signals.push('runtime-behavior-change');
  if (/(test\(|describe\(|assert|expect\(|pytest|unittest|jest|vitest)/.test(body)) signals.push('test-coverage-change');
  return signals;
}

function scoreRiskFromSignals(hunk, signals = []) {
  let score = 0;
  if (signals.includes('very-large-change')) score += 4;
  else if (signals.includes('large-change')) score += 2;
  if (signals.includes('security-surface')) score += 3;
  if (signals.includes('destructive-data-op')) score += 3;
  if (signals.includes('error-path-change')) score += 1;
  if (signals.includes('runtime-behavior-change')) score += 1;
  if (signals.includes('test-coverage-change')) score -= 1;
  if ((hunk.added || 0) === 0 && (hunk.removed || 0) > 25) score += 1;
  return score;
}

function riskFromScore(score) {
  if (score >= 6) return 'high';
  if (score >= 3) return 'medium';
  return 'low';
}

function summarizeSignals(signals = []) {
  if (!signals.length) return 'No high-sensitivity signals detected.';
  const labels = [];
  if (signals.includes('security-surface')) labels.push('security-sensitive changes');
  if (signals.includes('destructive-data-op')) labels.push('data-destructive operations');
  if (signals.includes('runtime-behavior-change')) labels.push('runtime behavior changes');
  if (signals.includes('error-path-change')) labels.push('error path handling changes');
  if (signals.includes('large-change') || signals.includes('very-large-change')) labels.push('large diff surface area');
  if (!labels.length) return 'Detected signal-bearing modifications.';
  return labels.join(', ');
}

function buildHunkCommentary(hunk, idx, risk, score, summary) {
  return [
    `Hunk ${idx + 1} in ${hunk.filePath || 'unknown file'}:${hunk.startLine || 1}`,
    `Changes: +${hunk.added} / -${hunk.removed} (score ${score})`,
    `Risk: ${risk}`,
    risk === 'high'
      ? `Hotspot: ${summary}. Validate with targeted tests and rollback readiness.`
      : risk === 'medium'
        ? `Moderate hotspot: ${summary}. Run regression checks around this path.`
        : `Low-risk hunk: ${summary}`,
  ].join(' | ');
}

export function buildDiffIntelligence(diffBody = '') {
  const parsed = parseHunks(diffBody);
  const hunks = parsed.map((hunk, idx) => {
    const signals = collectSignals(hunk);
    const score = scoreRiskFromSignals(hunk, signals);
    const risk = riskFromScore(score);
    const summary = summarizeSignals(signals);
    const hunkOut = {
      index: idx + 1,
      filePath: hunk.filePath,
      header: hunk.header,
      startLine: hunk.startLine,
      added: hunk.added,
      removed: hunk.removed,
      totalChanges: hunk.added + hunk.removed,
      risk,
      score,
      signals,
      summary,
      commentary: buildHunkCommentary(hunk, idx, risk, score, summary),
      preview: hunk.lines.slice(0, 12).join('\n'),
    };
    // Backward-compatible aliases used by existing patch preview renderers.
    hunkOut.file = hunkOut.filePath;
    hunkOut.line = hunkOut.startLine;
    return hunkOut;
  });

  const hotspots = hunks.filter((h) => h.risk !== 'low');
  const byFile = {};
  let totalAdded = 0;
  let totalRemoved = 0;
  let totalRiskScore = 0;
  for (const hunk of hunks) {
    totalAdded += toInteger(hunk.added, 0);
    totalRemoved += toInteger(hunk.removed, 0);
    totalRiskScore += toInteger(hunk.score, 0);
    const bucket = byFile[hunk.filePath] || { totalHunks: 0, highRisk: 0, mediumRisk: 0, lowRisk: 0, added: 0, removed: 0 };
    bucket.totalHunks += 1;
    bucket.added += toInteger(hunk.added, 0);
    bucket.removed += toInteger(hunk.removed, 0);
    if (hunk.risk === 'high') bucket.highRisk += 1;
    else if (hunk.risk === 'medium') bucket.mediumRisk += 1;
    else bucket.lowRisk += 1;
    byFile[hunk.filePath] = bucket;
  }

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalHunks: hunks.length,
      highRisk: hunks.filter((h) => h.risk === 'high').length,
      mediumRisk: hunks.filter((h) => h.risk === 'medium').length,
      lowRisk: hunks.filter((h) => h.risk === 'low').length,
      hotspots: hotspots.length,
      filesChanged: Object.keys(byFile).length,
      totalAdded,
      totalRemoved,
      totalRiskScore,
    },
    hunks,
    hotspots,
    byFile,
  };
}

export function formatDiffIntelligenceReport(intel, options = {}) {
  const payload = intel || buildDiffIntelligence('');
  const summary = payload.summary || {};
  const top = Math.max(1, toInteger(options.top, 8));
  const riskFilter = String(options.risk || 'all').toLowerCase();
  const includeRisk = new Set(['all', 'high', 'medium', 'low'].includes(riskFilter) ? [riskFilter] : ['all']);
  const selected = (payload.hunks || []).filter((hunk) => {
    if (includeRisk.has('all')) return true;
    return includeRisk.has(String(hunk.risk || 'low'));
  });
  const lines = [];
  lines.push('Diff Intelligence Snapshot');
  lines.push(`Generated: ${payload.generatedAt || new Date().toISOString()}`);
  lines.push(`Summary: hunks=${summary.totalHunks || 0}, high=${summary.highRisk || 0}, medium=${summary.mediumRisk || 0}, low=${summary.lowRisk || 0}, files=${summary.filesChanged || 0}, +${summary.totalAdded || 0}/-${summary.totalRemoved || 0}`);
  lines.push('');
  lines.push('Hotspots:');
  const rows = selected
    .slice()
    .sort((a, b) => toInteger(b.score, 0) - toInteger(a.score, 0))
    .slice(0, top);
  if (!rows.length) {
    lines.push('- none');
  } else {
    rows.forEach((hunk, idx) => {
      lines.push(`${idx + 1}. [${hunk.risk}] ${hunk.filePath || 'unknown'}:${hunk.startLine || 1} +${hunk.added || 0}/-${hunk.removed || 0} score=${hunk.score || 0}`);
      lines.push(`   ${hunk.summary || hunk.commentary || ''}`);
    });
  }
  return lines.join('\n');
}

export async function streamDiffCommentary(diffBody, { onChunk, delayMs = 35 } = {}) {
  const parsed = parseHunks(diffBody);
  const results = [];

  for (const hunk of parsed) {
    const signals = collectSignals(hunk);
    const score = scoreRiskFromSignals(hunk, signals);
    const risk = riskFromScore(score);

    const commentaryParts = [];
    if (signals.includes('security-surface')) commentaryParts.push('Security-sensitive changes detected');
    if (signals.includes('destructive-data-op')) commentaryParts.push('Destructive data operation');
    if (signals.includes('large-change') || signals.includes('very-large-change')) commentaryParts.push('Large change volume');
    if (signals.includes('error-path-change')) commentaryParts.push('Error handling modified');
    if (signals.includes('runtime-behavior-change')) commentaryParts.push('Runtime behavior changed');
    if (signals.includes('test-coverage-change')) commentaryParts.push('Test coverage affected');
    const commentary = commentaryParts.length ? commentaryParts.join('; ') : 'Standard changes';

    const result = {
      filePath: hunk.filePath || 'unknown',
      header: hunk.header || '',
      startLine: hunk.startLine || 1,
      added: hunk.added || 0,
      removed: hunk.removed || 0,
      risk,
      score,
      signals,
      commentary,
    };
    results.push(result);

    if (typeof onChunk === 'function') {
      onChunk(`[${risk.toUpperCase()}] ${hunk.filePath || 'unknown'}:${hunk.startLine || 1} +${hunk.added || 0}/-${hunk.removed || 0} — ${commentary}`);
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return results;
}
