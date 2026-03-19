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
