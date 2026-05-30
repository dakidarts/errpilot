/**
 * Kotlin error plugin.
 * Provides enhanced context for Kotlin errors.
 */

const KOTLIN_ERRORS = {
  NullPointerException: {
    description: 'A null reference was accessed.',
    commonCauses: [
      'Platform type returned null',
      'Unsafe !! usage',
    ],
  },
  IllegalStateException: {
    description: 'An operation was attempted in an invalid state.',
    commonCauses: [
      'State machine out of sync',
      'Improper lifecycle usage',
    ],
  },
  IndexOutOfBoundsException: {
    description: 'An index was outside the bounds of a collection.',
    commonCauses: [
      'Off-by-one errors',
      'Accessing empty lists',
    ],
  },
};

/**
 * Extract context from a Kotlin error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeKotlin(errorText) {
  if (typeof errorText !== 'string' || !errorText.trim()) {
    return null;
  }

  try {
    const context = [];

    const errorTypeMatch = errorText.match(/\b([A-Za-z]+Exception)\b/);
    if (errorTypeMatch) {
      const errorType = errorTypeMatch[1];
      const info = KOTLIN_ERRORS[errorType];
      if (info) {
        context.push(`Exception: ${errorType}`);
        context.push(`Description: ${info.description}`);
        context.push('Common causes:');
        info.commonCauses.forEach(c => context.push(`  - ${c}`));
      }
    }

    const stackLines = errorText.match(/at .+\((.+\.kt):(\d+)\)/g);
    if (stackLines) {
      context.push('\nStack trace locations:');
      stackLines.slice(0, 5).forEach(line => {
        const match = line.match(/at (.+)\((.+\.kt):(\d+)\)/);
        if (match) {
          context.push(`  - ${match[2]}:${match[3]} in ${match[1].trim()}`);
        }
      });
    }

    return context.length > 0 ? context.join('\n') : null;
  } catch (e) {
    return null;
  }
}

export const meta = {
  language: 'kotlin',
  name: 'Kotlin Error Analyzer',
};
