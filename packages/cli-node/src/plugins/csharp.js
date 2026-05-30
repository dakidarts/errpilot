/**
 * C# error plugin.
 * Provides enhanced context for C#/.NET errors.
 */

const CSHARP_ERRORS = {
  NullReferenceException: {
    description: 'A null object was accessed.',
    commonCauses: [
      'Object not initialized before use',
      'Null return value from a method',
    ],
  },
  ArgumentNullException: {
    description: 'A null argument was passed where it is not allowed.',
    commonCauses: [
      'Missing required argument',
      'Dependency injection returned null',
    ],
  },
  IndexOutOfRangeException: {
    description: 'An index was outside the bounds of an array.',
    commonCauses: [
      'Off-by-one errors in loops',
      'Accessing an empty array',
    ],
  },
  InvalidOperationException: {
    description: 'The object is in an invalid state for this operation.',
    commonCauses: [
      'Calling methods in the wrong order',
      'Using a collection modified during enumeration',
    ],
  },
  FileNotFoundException: {
    description: 'A required file could not be found.',
    commonCauses: [
      'Incorrect file path',
      'File not copied to output directory',
    ],
  },
};

/**
 * Extract context from a C# error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeCSharp(errorText) {
  const context = [];

  const exceptionMatch = errorText.match(/\b([A-Za-z]+Exception)\b/);
  if (exceptionMatch) {
    const errorType = exceptionMatch[1];
    const info = CSHARP_ERRORS[errorType];
    if (info) {
      context.push(`Exception: ${errorType}`);
      context.push(`Description: ${info.description}`);
      context.push('Common causes:');
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
    } else {
      context.push(`Exception: ${errorType}`);
      context.push(`Description: An unexpected .NET exception occurred.`);
    }
  }

  const compilerMatch = errorText.match(/\bCS\d{4}\b/);
  if (compilerMatch) {
    context.push(`Compiler Error: ${compilerMatch[0]}`);
  }

  const stackLines = errorText.match(/at .+ in .+\.cs:line \d+/g);
  if (stackLines) {
    context.push('\nStack trace locations:');
    stackLines.slice(0, 5).forEach(line => {
      const match = line.match(/at (.+) in (.+\.cs):line (\d+)/);
      if (match) {
        context.push(`  - ${match[2]}:${match[3]} in ${match[1].trim()}`);
      }
    });
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'csharp',
  name: 'C# Error Analyzer',
};
