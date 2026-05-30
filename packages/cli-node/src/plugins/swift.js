/**
 * Swift error plugin.
 * Provides enhanced context for Swift errors.
 */

const SWIFT_ERRORS = {
  'Fatal error': {
    description: 'A fatal error occurred, causing the program to terminate.',
    commonCauses: [
      'Force-unwrapping a nil optional',
      'Array index out of range',
    ],
  },
  'Unexpectedly found nil': {
    description: 'A nil optional was force-unwrapped.',
    commonCauses: [
      'Force-unwrapping without a nil check',
      'Implicitly unwrapped optional is nil',
    ],
  },
};

/**
 * Extract context from a Swift error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeSwift(errorText) {
  if (typeof errorText !== 'string' || !errorText.trim()) {
    return null;
  }

  try {
    const context = [];

    for (const [key, info] of Object.entries(SWIFT_ERRORS)) {
      if (errorText.includes(key)) {
        context.push(`Error: ${key}`);
        context.push(`Description: ${info.description}`);
        context.push('Common causes:');
        info.commonCauses.forEach(c => context.push(`  - ${c}`));
        break;
      }
    }

    const stackLines = errorText.match(/([^\s]+\.swift):(\d+):(\d+)/g);
    if (stackLines) {
      const uniqueFiles = [...new Set(stackLines)];
      context.push('\nLocations:');
      uniqueFiles.slice(0, 5).forEach(line => context.push(`  - ${line}`));
    }

    return context.length > 0 ? context.join('\n') : null;
  } catch (e) {
    return null;
  }
}

export const meta = {
  language: 'swift',
  name: 'Swift Error Analyzer',
};
