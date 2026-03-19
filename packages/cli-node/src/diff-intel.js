function parseHunks(diffBody = '') {
  const lines = diffBody.split('\n');
  const hunks = [];
  let currentFile = '';
  let current = null;

  for (const line of lines) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('@@')) {
      if (current) hunks.push(current);
      current = {
        filePath: currentFile,
        header: line,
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

function scoreRisk(hunk) {
  let score = 0;
  const body = hunk.lines.join('\n').toLowerCase();
  if (hunk.added + hunk.removed > 50) score += 3;
  if (/(auth|token|password|secret|permission|role|policy|crypto|ssl|tls)/.test(body)) score += 3;
  if (/(delete|drop|truncate|rm\s+-rf|migration|schema)/.test(body)) score += 3;
  if (/(try\s*\{|catch\s*\(|throw\s+new)/.test(body)) score += 1;
  if (/(test\(|describe\(|assert|expect\()/.test(body)) score -= 1;

  if (score >= 6) return 'high';
  if (score >= 3) return 'medium';
  return 'low';
}

export function buildDiffIntelligence(diffBody = '') {
  const hunks = parseHunks(diffBody).map((hunk, idx) => {
    const risk = scoreRisk(hunk);
    const commentary = [
      `Hunk ${idx + 1} in ${hunk.filePath || 'unknown file'}`,
      `Changes: +${hunk.added} / -${hunk.removed}`,
      `Risk: ${risk}`,
      risk === 'high'
        ? 'Hotspot: security/data-integrity sensitive area. Validate with focused tests.'
        : risk === 'medium'
          ? 'Hotspot: moderate behavior impact possible. Run targeted regression checks.'
          : 'Low-risk hunk based on structural signals.',
    ].join(' | ');

    return {
      filePath: hunk.filePath,
      header: hunk.header,
      added: hunk.added,
      removed: hunk.removed,
      risk,
      commentary,
      preview: hunk.lines.slice(0, 10).join('\n'),
    };
  });

  const hotspots = hunks.filter((h) => h.risk !== 'low');
  return {
    hunks,
    hotspots,
    summary: {
      totalHunks: hunks.length,
      highRisk: hunks.filter((h) => h.risk === 'high').length,
      mediumRisk: hunks.filter((h) => h.risk === 'medium').length,
      lowRisk: hunks.filter((h) => h.risk === 'low').length,
    },
  };
}

export async function streamDiffCommentary(diffBody, { onChunk, delayMs = 35 } = {}) {
  const intel = buildDiffIntelligence(diffBody);
  for (const hunk of intel.hunks) {
    const chunk = `[diff-intel] ${hunk.commentary}`;
    if (typeof onChunk === 'function') onChunk(chunk, hunk);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return intel;
}
