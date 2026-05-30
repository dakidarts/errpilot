/**
 * Ruby error plugin.
 * Provides enhanced context for Ruby errors.
 */

const RUBY_ERRORS = {
  NoMethodError: {
    description: 'A method was called on an object that does not support it.',
    commonCauses: [
      'Calling a method on nil',
      'Typo in method name',
      'Wrong object type',
    ],
  },
  NameError: {
    description: 'A variable or constant was referenced that does not exist.',
    commonCauses: [
      'Typo in variable or constant name',
      'Missing require statement',
    ],
  },
  ArgumentError: {
    description: 'An argument was invalid or missing.',
    commonCauses: [
      'Wrong number of arguments',
      'Invalid argument type or value',
    ],
  },
  TypeError: {
    description: 'A value was of the wrong type.',
    commonCauses: [
      'Passing wrong type to a method',
      'Unexpected nil value',
    ],
  },
  LoadError: {
    description: 'A file or library could not be loaded.',
    commonCauses: [
      'Missing gem or file',
      'Incorrect load path',
    ],
  },
  SyntaxError: {
    description: 'Invalid Ruby syntax.',
    commonCauses: [
      'Missing end for a block',
      'Mismatched brackets or quotes',
    ],
  },
};

/**
 * Extract context from a Ruby error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeRuby(errorText) {
  if (typeof errorText !== 'string' || !errorText.trim()) {
    return null;
  }

  try {
    const context = [];

    const errorTypeMatch = errorText.match(/\b([A-Za-z]+Error)\b/);
    if (errorTypeMatch) {
      const errorType = errorTypeMatch[1];
      const info = RUBY_ERRORS[errorType];
      if (info) {
        context.push(`Error Type: ${errorType}`);
        context.push(`Description: ${info.description}`);
        context.push('Common causes:');
        info.commonCauses.forEach(c => context.push(`  - ${c}`));
      }
    }

    const stackLines = errorText.match(/from (.+\.rb):(\d+):in [`'](.+?)[']/g);
    if (stackLines) {
      context.push('\nStack trace locations:');
      stackLines.slice(0, 5).forEach(line => {
        const match = line.match(/from (.+\.rb):(\d+):in [`'](.+?)[']/);
        if (match) {
          context.push(`  - ${match[1]}:${match[2]} in ${match[3]}`);
        }
      });
    }

    if (/rails/i.test(errorText) || /activerecord/i.test(errorText)) {
      context.push('\nFramework: Rails');
      context.push('Tips:');
      context.push('  - Check migrations and schema versions');
      context.push('  - Verify model validations and associations');
    }

    return context.length > 0 ? context.join('\n') : null;
  } catch (e) {
    return null;
  }
}

export const meta = {
  language: 'ruby',
  name: 'Ruby Error Analyzer',
};
