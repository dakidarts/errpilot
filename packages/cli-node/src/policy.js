const SECURITY_RULES = [
  {
    id: 'security.no-disable-cert-validation',
    severity: 'high',
    pattern: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0|verify\s*=\s*False|ssl\s*:\s*false/i,
    message: 'Disables TLS certificate validation.',
    suggestion: 'Keep TLS verification enabled and use trusted CA configuration.',
  },
  {
    id: 'security.no-eval',
    severity: 'high',
    pattern: /\beval\s*\(|new\s+Function\s*\(/i,
    message: 'Introduces dynamic code execution.',
    suggestion: 'Replace with explicit parsing/dispatch logic.',
  },
  {
    id: 'security.shell-injection-risk',
    severity: 'medium',
    pattern: /child_process\.(exec|spawn)\s*\(.*\+/i,
    message: 'Potential shell command injection via string concatenation.',
    suggestion: 'Use argument arrays and sanitize untrusted input.',
  },
  {
    id: 'security.no-hardcoded-secrets',
    severity: 'high',
    pattern: /(password|secret|api_?key|token|access_?key)\s*[:=]\s*['\"][^'\"]{8,}['\"]/i,
    message: 'Potential hardcoded secret or credential.',
    suggestion: 'Use environment variables or a secrets manager.',
  },
  {
    id: 'security.no-sql-injection',
    severity: 'high',
    pattern: /(execute|query|raw)\s*\(.*\+.*['\"]|`.*\$\{.*\}.*`/i,
    message: 'Potential SQL injection via string concatenation or template literal.',
    suggestion: 'Use parameterized queries or an ORM.',
  },
  {
    id: 'security.no-xss-risk',
    severity: 'high',
    pattern: /innerHTML\s*=|document\.write\s*\(|dangerouslySetInnerHTML/i,
    message: 'Potential cross-site scripting (XSS) vulnerability.',
    suggestion: 'Use textContent, createElement, or sanitize HTML input.',
  },
  {
    id: 'security.no-path-traversal',
    severity: 'high',
    pattern: /path\.join\s*\(.*req\.|path\.resolve\s*\(.*req\.|fs\.\w+Sync?\s*\(.*req\./i,
    message: 'Potential path traversal with user input.',
    suggestion: 'Validate and sanitize file paths before use.',
  },
  {
    id: 'security.no-weak-crypto',
    severity: 'medium',
    pattern: /md5|sha1(?!256|384|512)|des(?!ede)|rc4|rot13/i,
    message: 'Use of weak or deprecated cryptographic algorithm.',
    suggestion: 'Use SHA-256+, AES, or modern cryptographic primitives.',
  },
  {
    id: 'security.no-console-log-sensitive',
    severity: 'medium',
    pattern: /console\.\w+\s*\(.*password|console\.\w+\s*\(.*secret|console\.\w+\s*\(.*token/i,
    message: 'Potential logging of sensitive data.',
    suggestion: 'Redact sensitive fields before logging.',
  },
  {
    id: 'security.no-sync-io',
    severity: 'low',
    pattern: /fs\.\w+Sync\s*\(/i,
    message: 'Synchronous I/O operation blocks the event loop.',
    suggestion: 'Use async fs methods (promises or callbacks).',
  },
];

const LICENSE_RESTRICTED = [
  { pattern: /GPL/i, severity: 'high', note: 'GPL requires derivative works to be GPL-licensed.' },
  { pattern: /AGPL/i, severity: 'high', note: 'AGPL requires network use to be open-sourced.' },
  { pattern: /SSPL/i, severity: 'high', note: 'SSPL has restrictive service-use requirements.' },
  { pattern: /CC-BY-NC/i, severity: 'medium', note: 'CC-BY-NC prohibits commercial use.' },
];

function parseDiffFiles(diffBody = '') {
  const lines = diffBody.split('\n');
  const files = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      if (current) files.push(current);
      current = { filePath: '', addedLines: [] };
      continue;
    }
    if (!current) continue;
    if (line.startsWith('+++ b/')) {
      current.filePath = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      current.addedLines.push(line.slice(1));
    }
  }
  if (current) files.push(current);
  return files.filter((file) => file.filePath);
}

export function runPolicyChecks(diffBody = '', { maxLineLength = 140 } = {}) {
  const files = parseDiffFiles(diffBody);
  const violations = [];

  for (const file of files) {
    const lowerPath = file.filePath.toLowerCase();

    for (const addedLine of file.addedLines) {
      for (const rule of SECURITY_RULES) {
        if (rule.pattern.test(addedLine)) {
          violations.push({
            id: rule.id,
            severity: rule.severity,
            category: 'security',
            filePath: file.filePath,
            line: addedLine.slice(0, 220),
            message: rule.message,
            suggestion: rule.suggestion,
          });
        }
      }

      if (addedLine.length > maxLineLength) {
        violations.push({
          id: 'style.max-line-length',
          severity: 'low',
          category: 'style',
          filePath: file.filePath,
          line: addedLine.slice(0, 220),
          message: `Line exceeds ${maxLineLength} characters.`,
          suggestion: 'Wrap line or extract helper function/constant.',
        });
      }
    }

    const dependencySignals = file.addedLines.some((line) => {
      if (lowerPath.endsWith('package.json')) {
        return /"dependencies"\s*:|"devDependencies"\s*:|"peerDependencies"\s*:|"optionalDependencies"\s*:/.test(line);
      }
      if (lowerPath.includes('requirements') || lowerPath.endsWith('pyproject.toml') || lowerPath.endsWith('poetry.lock')) {
        return /\S+\s*(==|>=|<=|~=|!=|>)\s*\S+/.test(line) || /^\s*[^#\s][a-z0-9._-]+\s*$/i.test(line);
      }
      return false;
    });

    if (dependencySignals) {
      violations.push({
        id: 'license.review-new-dependency',
        severity: 'medium',
        category: 'license',
        filePath: file.filePath,
        line: '',
        message: 'Dependency-related changes detected; verify license compliance.',
        suggestion: 'Run license scanner and confirm policy allowlist.',
      });

      for (const addedLine of file.addedLines) {
        for (const restricted of LICENSE_RESTRICTED) {
          if (restricted.pattern.test(addedLine)) {
            violations.push({
              id: `license.restricted-${restricted.pattern.source.slice(0, 10)}`,
              severity: restricted.severity,
              category: 'license',
              filePath: file.filePath,
              line: addedLine.slice(0, 220),
              message: `Potentially restricted license detected: ${restricted.note}`,
              suggestion: 'Verify license compatibility with project policy.',
            });
          }
        }
      }
    }

    for (const addedLine of file.addedLines) {
      if (/\bTODO\b|\bFIXME\b|\bHACK\b|\bXXX\b/i.test(addedLine)) {
        violations.push({
          id: 'style.code-comment-marker',
          severity: 'low',
          category: 'style',
          filePath: file.filePath,
          line: addedLine.slice(0, 220),
          message: 'Code comment marker (TODO/FIXME/HACK/XXX) found.',
          suggestion: 'Resolve or track in issue tracker.',
        });
      }

      if (/^[ \t]+$/.test(addedLine)) {
        violations.push({
          id: 'style.trailing-whitespace',
          severity: 'low',
          category: 'style',
          filePath: file.filePath,
          line: '',
          message: 'Line contains trailing whitespace.',
          suggestion: 'Remove trailing whitespace.',
        });
      }

      if (/\t/.test(addedLine)) {
        violations.push({
          id: 'style.tab-character',
          severity: 'low',
          category: 'style',
          filePath: file.filePath,
          line: addedLine.slice(0, 220),
          message: 'Tab character found; prefer spaces.',
          suggestion: 'Configure editor to use spaces.',
        });
      }
    }
  }

  const summary = {
    total: violations.length,
    high: violations.filter((v) => v.severity === 'high').length,
    medium: violations.filter((v) => v.severity === 'medium').length,
    low: violations.filter((v) => v.severity === 'low').length,
    approvedAutofixes: violations
      .filter((v) => v.category === 'style' || v.id === 'license.review-new-dependency')
      .map((v) => ({ id: v.id, suggestion: v.suggestion, filePath: v.filePath })),
  };

  return { summary, violations };
}
