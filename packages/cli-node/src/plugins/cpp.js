/**
 * C++ error plugin.
 * Provides enhanced context for C++ compiler/runtime errors.
 */

const CPP_ERROR_CATEGORIES = {
  compile: {
    patterns: [
      /error:.*\.(?:cpp|cc|cxx|h|hpp):\d+/,
      /warning:.*\.(?:cpp|cc|cxx|h|hpp):\d+/,
      /no matching function for call to/,
      /template argument .* is invalid/,
      /expected .* before/,
    ],
    description: 'Compile-time error — the compiler found issues in your C++ code.',
    tips: [
      'Check function overload signatures and includes',
      'Verify template argument types and order',
      'Compile with -Wall -Wextra for more hints',
    ],
  },
  linker: {
    patterns: [
      /undefined reference to/,
      /ld:.*symbol\(s\) not found/,
      /collect2: error:/,
    ],
    description: 'Linker error — missing symbols at link time.',
    tips: [
      'Ensure all translation units are linked',
      'Link required libraries in the correct order',
      'Check for missing function definitions',
    ],
  },
  runtime: {
    patterns: [
      /segmentation fault/i,
      /SIGSEGV/i,
      /std::bad_alloc/,
      /pure virtual method called/,
      /terminate called after throwing an instance of/,
    ],
    description: 'Runtime error — invalid memory access or exception.',
    tips: [
      'Check pointer ownership and lifetimes',
      'Use sanitizers (ASAN/UBSAN) to locate issues',
      'Catch and log exceptions with types',
    ],
  },
};

/**
 * Extract context from a C++ error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeCpp(errorText) {
  const context = [];

  for (const [category, info] of Object.entries(CPP_ERROR_CATEGORIES)) {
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

  const fileMatches = errorText.match(/(\S+\.(?:cpp|cc|cxx|h|hpp)):(\d+)(?::(\d+))?/g);
  if (fileMatches) {
    const uniqueFiles = [...new Set(fileMatches)];
    context.push('\nLocations:');
    uniqueFiles.slice(0, 5).forEach(f => context.push(`  - ${f}`));
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'c_cpp',
  name: 'C++ Error Analyzer',
};
