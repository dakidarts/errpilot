/**
 * GitHub Actions CI annotations helpers.
 */

const LOCATION_PATTERNS = [
  // Python: File "app.py", line 42
  /File "(.+?)", line (\d+)/,
  // JS/TS: at foo (path/file.js:12:34)
  /\((.+?):(\d+):(\d+)\)/,
  // JS/TS: path/file.js:12:34
  /(^|\s)([^\s]+\.(?:js|ts|jsx|tsx)):(\d+):(\d+)/,
  // Go: path/file.go:12
  /(^|\s)([^\s]+\.go):(\d+)/,
  // Rust: --> src/main.rs:12:8
  /--> (.+?):(\d+):(\d+)/,
  // Java: (Foo.java:123)
  /\(([^()]+\.java):(\d+)\)/,
  // C/C++: file.c:123
  /(^|\s)([^\s]+\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)/,
];

/**
 * Extract a file/line/col location from an error text.
 * @param {string} text
 * @returns {{ file?: string, line?: number, col?: number }}
 */
export function extractLocation(text) {
  for (const pattern of LOCATION_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;

    // Patterns with file/line/col
    if (match.length >= 4) {
      const file = match[1] || match[2];
      const line = Number(match[2] || match[3]);
      const col = Number(match[3] || match[4]);
      if (file && Number.isFinite(line)) {
        return { file, line, col: Number.isFinite(col) ? col : undefined };
      }
    }

    // Patterns with file/line only
    if (match.length >= 3) {
      const file = match[1] || match[2];
      const line = Number(match[2] || match[3]);
      if (file && Number.isFinite(line)) {
        return { file, line };
      }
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
  return value
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

/**
 * Build a GitHub Actions annotation line.
 * @param {object} options
 * @param {'error'|'warning'|'notice'} options.level
 * @param {string} options.message
 * @param {string} [options.file]
 * @param {number} [options.line]
 * @param {number} [options.col]
 * @returns {string}
 */
export function buildAnnotation({ level, message, file, line, col }) {
  const props = [];
  if (file) props.push(`file=${encodeGhValue(file)}`);
  if (line) props.push(`line=${line}`);
  if (col) props.push(`col=${col}`);

  const propsPart = props.length ? ` ${props.join(',')}` : '';
  return `::${level}${propsPart}::${encodeGhValue(message)}`;
}
