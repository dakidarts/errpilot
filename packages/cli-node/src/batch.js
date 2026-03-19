/**
 * Batch log ingestion helpers.
 */

const START_PATTERNS = [
  /Traceback \(most recent call last\)/,
  /^\w*Error:/m,
  /^\w*Warning:/m,
  /error\[E\d{4}\]/i,
  /Exception in thread/i,
  /^panic:/i,
  /runtime error:/i,
  /UnhandledPromiseRejection/i,
  /ERR_MODULE_NOT_FOUND/i,
  /Cannot find module/i,
  /error TS\d+/i,
  /TypeError:/,
  /ReferenceError:/,
  /SyntaxError:/,
];

/**
 * Extract error blocks from raw log text.
 * @param {string} text
 * @param {object} options
 * @param {number} options.maxBlocks
 * @param {number} options.maxLinesPerBlock
 * @returns {string[]}
 */
export function extractErrorBlocks(text, { maxBlocks = 20, maxLinesPerBlock = 120 } = {}) {
  const lines = text.split('\n');
  const startIndexes = [];
  let inTraceback = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Keep Python traceback blocks intact instead of splitting on trailing "*Error:" lines.
    if (/Traceback \(most recent call last\)/.test(line)) {
      inTraceback = true;
      startIndexes.push(i);
      continue;
    }

    if (inTraceback) {
      const tracebackEnded = line.trim() === '' || /^(INFO|DEBUG|WARN|WARNING|ERROR)\b/.test(line);
      if (!tracebackEnded) continue;
      inTraceback = false;
    }

    if (START_PATTERNS.some(p => p.test(line))) {
      startIndexes.push(i);
    }
  }

  if (startIndexes.length === 0) {
    const trimmed = text.trim();
    return trimmed ? [trimmed] : [];
  }

  const blocks = [];

  for (let i = 0; i < startIndexes.length; i++) {
    if (blocks.length >= maxBlocks) break;

    const start = startIndexes[i];
    const end = i + 1 < startIndexes.length ? startIndexes[i + 1] : lines.length;

    const slice = lines.slice(start, Math.min(end, start + maxLinesPerBlock));
    const block = slice.join('\n').trim();
    if (block) blocks.push(block);
  }

  return blocks;
}
