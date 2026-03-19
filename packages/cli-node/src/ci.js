/**
 * GitHub Actions CI annotations helpers.
 */

const LOCATION_PATTERNS = [
  // Python: File "app.py", line 42
  { regex: /File "(.+?)", line (\d+)/, file: 1, line: 2 },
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
