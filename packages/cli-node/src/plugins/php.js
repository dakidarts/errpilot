/**
 * PHP error plugin.
 * Provides enhanced context for PHP errors.
 */

const PHP_ERRORS = {
  'Fatal error': {
    description: 'A fatal error stopped execution.',
    commonCauses: [
      'Calling an undefined function or method',
      'Using a class that does not exist',
      'Out of memory or maximum execution time exceeded',
    ],
  },
  'Parse error': {
    description: 'A syntax error was found while parsing PHP.',
    commonCauses: [
      'Missing semicolon or bracket',
      'Mismatched quotes or parentheses',
      'Invalid PHP syntax',
    ],
  },
  Warning: {
    description: 'A runtime warning occurred, but execution continued.',
    commonCauses: [
      'Including a missing file',
      'Invalid argument type',
      'Deprecated or unsafe usage',
    ],
  },
  Notice: {
    description: 'A minor issue occurred, often due to undefined variables.',
    commonCauses: [
      'Using a variable before assignment',
      'Array index not defined',
    ],
  },
  Deprecated: {
    description: 'A deprecated feature was used.',
    commonCauses: [
      'Old function usage',
      'Deprecated PHP features in newer versions',
    ],
  },
};

/**
 * Extract context from a PHP error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzePhp(errorText) {
  const context = [];

  const errorTypeMatch = errorText.match(/PHP (Fatal error|Parse error|Warning|Notice|Deprecated):/i);
  if (errorTypeMatch) {
    const errorType = errorTypeMatch[1];
    const infoKey = Object.keys(PHP_ERRORS).find(k => k.toLowerCase() === errorType.toLowerCase());
    const info = infoKey ? PHP_ERRORS[infoKey] : null;
    if (info) {
      context.push(`Error Type: ${infoKey}`);
      context.push(`Description: ${info.description}`);
      context.push('Common causes:');
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
    } else {
      context.push(`Error Type: ${errorType}`);
      context.push(`Description: An unexpected PHP error occurred.`);
    }
  }

  const locationMatch = errorText.match(/\s(in|on line)\s+(.+?\.php)(?:(?:\s+on\s+line\s+|:)(\d+))?/i);
  if (locationMatch) {
    const file = locationMatch[2];
    const line = locationMatch[3];
    context.push(`\nLocation: ${file}${line ? `:${line}` : ''}`);
  }

  const stackLines = errorText.match(/#\d+\s+.+/g);
  if (stackLines) {
    context.push('\nStack trace:');
    stackLines.slice(0, 5).forEach(line => context.push(`  - ${line.trim()}`));
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'php',
  name: 'PHP Error Analyzer',
};
