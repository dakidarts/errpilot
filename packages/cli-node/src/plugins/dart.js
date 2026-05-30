/**
 * Dart/Flutter error plugin.
 * Provides enhanced context for Dart and Flutter errors.
 */

const DART_ERRORS = {
  NoSuchMethodError: {
    description: 'A method was called on an object that does not support it.',
    commonCauses: [
      'Calling a method on null',
      'Typo in method name',
      'Wrong object type',
    ],
  },
  RangeError: {
    description: 'An index was outside the valid range.',
    commonCauses: [
      'Off-by-one errors in loops',
      'Accessing empty lists',
    ],
  },
  AssertionError: {
    description: 'An assertion failed at runtime.',
    commonCauses: [
      'Unexpected null or invalid state',
      'Failed invariant check',
    ],
  },
};

/**
 * Extract context from a Dart/Flutter error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeDart(errorText) {
  if (typeof errorText !== 'string' || !errorText.trim()) {
    return null;
  }

  try {
    const context = [];

    const errorTypeMatch = errorText.match(/\b(NoSuchMethodError|RangeError|AssertionError|TypeError|Exception)\b/);
    if (errorTypeMatch) {
      const errorType = errorTypeMatch[1];
      const info = DART_ERRORS[errorType];
      if (info) {
        context.push(`Error Type: ${errorType}`);
        context.push(`Description: ${info.description}`);
        context.push('Common causes:');
        info.commonCauses.forEach(c => context.push(`  - ${c}`));
      } else {
        context.push(`Error Type: ${errorType}`);
      }
    }

    const stackLines = errorText.match(/#\d+\s+.+\(.+\.dart:\d+:\d+\)/g);
    if (stackLines) {
      context.push('\nStack trace locations:');
      stackLines.slice(0, 5).forEach(line => {
        const match = line.match(/#\d+\s+(.+)\((.+\.dart):(\d+):(\d+)\)/);
        if (match) {
          context.push(`  - ${match[2]}:${match[3]}:${match[4]} in ${match[1].trim()}`);
        }
      });
    }

    if (/flutter/i.test(errorText)) {
      context.push('\nFramework: Flutter');
      context.push('Tips:');
      context.push('  - Check widget build methods and state updates');
      context.push('  - Use Flutter error widgets and debug paint to locate issues');
    }

    return context.length > 0 ? context.join('\n') : null;
  } catch (e) {
    return null;
  }
}

export const meta = {
  language: 'dart',
  name: 'Dart/Flutter Error Analyzer',
};
