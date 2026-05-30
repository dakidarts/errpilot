/**
 * Java error plugin.
 * Provides enhanced context for Java errors.
 */

const JAVA_ERRORS = {
  NullPointerException: {
    description: 'A null reference was accessed.',
    commonCauses: [
      'Object not initialized before use',
      'Method returned null unexpectedly',
    ],
  },
  IndexOutOfBoundsException: {
    description: 'An index was outside the bounds of a list/array.',
    commonCauses: [
      'Off-by-one errors in loops',
      'Accessing an empty list',
    ],
  },
  ClassNotFoundException: {
    description: 'A class could not be found at runtime.',
    commonCauses: [
      'Missing dependency on classpath',
      'Wrong class name or package',
    ],
  },
  NoClassDefFoundError: {
    description: 'A class was found at compile time but missing at runtime.',
    commonCauses: [
      'Dependency missing from runtime classpath',
      'Version mismatch in dependencies',
    ],
  },
};

/**
 * Extract context from a Java error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeJava(errorText) {
  const context = [];

  const errorTypeMatch = errorText.match(/\b([A-Za-z]*(?:Exception|Error))\b/);
  if (errorTypeMatch) {
    const errorType = errorTypeMatch[1];
    const info = JAVA_ERRORS[errorType];
    if (info) {
      context.push(`Exception: ${errorType}`);
      context.push(`Description: ${info.description}`);
      context.push('Common causes:');
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
    } else {
      context.push(`Exception: ${errorType}`);
      context.push(`Description: An unexpected Java error occurred.`);
    }
  }

  const stackLines = errorText.match(/at .+\((.+\.java):(\d+)\)/g);
  if (stackLines) {
    context.push('\nStack trace locations:');
    stackLines.slice(0, 5).forEach(line => {
      const match = line.match(/at (.+)\((.+\.java):(\d+)\)/);
      if (match) {
        context.push(`  - ${match[2]}:${match[3]} in ${match[1].trim()}`);
      }
    });
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'java',
  name: 'Java Error Analyzer',
};
