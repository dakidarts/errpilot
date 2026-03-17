/**
 * Redaction utilities for sensitive data.
 */

const DEFAULT_PATTERNS = [
  { label: 'openai_key', pattern: /sk-[A-Za-z0-9]{20,}/g },
  { label: 'github_token', pattern: /ghp_[A-Za-z0-9]{30,}/g },
  { label: 'slack_token', pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { label: 'aws_access_key', pattern: /AKIA[0-9A-Z]{16}/g },
  { label: 'private_key', pattern: /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g },
  { label: 'jwt', pattern: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+/g },
  { label: 'password_kv', pattern: /(password|passwd|pwd|secret)\s*[:=]\s*[^\s]+/gi },
  { label: 'api_key_kv', pattern: /(api[_-]?key|token)\s*[:=]\s*[^\s]+/gi },
];

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/**
 * Redact sensitive values from a string.
 * @param {string} text
 * @param {object} options
 * @param {boolean} options.redactEmails
 * @returns {{ redacted: string, redactedCount: number }}
 */
export function redactText(text, { redactEmails = false } = {}) {
  let redacted = text;
  let redactedCount = 0;

  for (const rule of DEFAULT_PATTERNS) {
    const matches = redacted.match(rule.pattern);
    if (matches) redactedCount += matches.length;
    redacted = redacted.replace(rule.pattern, `[REDACTED:${rule.label}]`);
  }

  if (redactEmails) {
    const matches = redacted.match(EMAIL_PATTERN);
    if (matches) redactedCount += matches.length;
    redacted = redacted.replace(EMAIL_PATTERN, '[REDACTED:email]');
  }

  return { redacted, redactedCount };
}
