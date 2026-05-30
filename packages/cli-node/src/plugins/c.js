/**
 * C error plugin.
 * Provides enhanced context for C compiler/runtime errors.
 */

const C_ERROR_CATEGORIES = {
  compile: {
    patterns: [
      /error:.*\.(?:c|h):\d+/,
      /warning:.*\.(?:c|h):\d+/,
      /implicit declaration of function/,
      /conflicting types for/,
      /expected .* before/,
    ],
    description: 'Compile-time error — the compiler found issues in your C code.',
    tips: [
      'Check function declarations and includes',
      'Verify types match function signatures',
      'Enable -Wall to see additional warnings',
    ],
  },
  linker: {
    patterns: [
      /undefined reference to/,
      /ld:.*symbol\(s\) not found/,
      /collect2: error:/,
    ],
    description: 'Linker error — the compiler could not find a referenced symbol.',
    tips: [
      'Make sure all source files are compiled and linked',
      'Link with the correct libraries (e.g., -lm)',
      'Check for missing function definitions',
    ],
  },
  runtime: {
    patterns: [
      /segmentation fault/i,
      /SIGSEGV/i,
      /bus error/i,
      /double free/i,
      /invalid free/i,
    ],
    description: 'Runtime memory error — invalid memory access or corruption.',
    tips: [
      'Check pointer initialization and bounds',
      'Use valgrind or address sanitizer',
      'Avoid using freed memory',
    ],
  },
};

/**
 * Extract context from a C error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeC(errorText) {
  const context = [];

  for (const [category, info] of Object.entries(C_ERROR_CATEGORIES)) {
    for (const pattern of info.patterns) {
      if (pattern.test(errorText)) {
        context.push(`Category: ${category}`);
        context.push(`Description: ${info.description}`);
        context.push('Tips:');
        info.tips.forEach(t => context.push(`  - ${t}`));
        break;
      }
    }
  }

  const fileMatches = errorText.match(/(\S+\.(?:c|h)):(\d+)(?::(\d+))?/g);
  if (fileMatches) {
    const uniqueFiles = [...new Set(fileMatches)];
    context.push('\nLocations:');
    uniqueFiles.slice(0, 5).forEach(f => context.push(`  - ${f}`));
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'c',
  name: 'C Error Analyzer',
};
