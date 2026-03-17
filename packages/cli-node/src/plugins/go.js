/**
 * Go error plugin.
 * Provides enhanced context for Go panics and compile errors.
 */

const GO_ERROR_CATEGORIES = {
  panic: {
    patterns: [
      /panic:/,
      /runtime error:/,
      /goroutine \d+ \[running\]/,
    ],
    description: 'Runtime panic — the program crashed due to an unrecoverable error.',
    tips: [
      'Use recover() in a deferred function to catch panics',
      'Check for nil pointer dereferences',
      'Validate array/slice indices before accessing',
    ],
  },
  nilPointer: {
    patterns: [
      /nil pointer dereference/,
      /invalid memory address/,
    ],
    description: 'Nil pointer dereference — you tried to use a nil pointer.',
    tips: [
      'Always check if a pointer is nil before dereferencing',
      'Initialize your structs and pointers properly',
      'Check error returns from functions that return (*T, error)',
    ],
  },
  compile: {
    patterns: [
      /undefined:/,
      /cannot use .* as .* in/,
      /imported and not used/,
      /declared but not used/,
    ],
    description: 'Compile error — the Go compiler found an issue in your code.',
    tips: [
      'Go requires all imports and variables to be used',
      'Use _ to discard unused variables',
      'Check type compatibility for assignments',
    ],
  },
  concurrency: {
    patterns: [
      /fatal error: concurrent map/,
      /all goroutines are asleep/,
      /deadlock/,
    ],
    description: 'Concurrency error — issue with goroutines, channels, or shared data.',
    tips: [
      'Use sync.Mutex or sync.RWMutex for shared map access',
      'Use sync.Map for concurrent map operations',
      'Check for deadlocks in channel communication',
      'Ensure goroutines can make progress',
    ],
  },
};

/**
 * Extract context from a Go error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeGo(errorText) {
  const context = [];

  // Check error categories
  for (const [category, info] of Object.entries(GO_ERROR_CATEGORIES)) {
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

  // Extract file locations
  const fileMatches = errorText.match(/(\S+\.go):(\d+)/g);
  if (fileMatches) {
    const uniqueFiles = [...new Set(fileMatches)];
    context.push('\nLocations:');
    uniqueFiles.slice(0, 5).forEach(f => context.push(`  - ${f}`));
  }

  // Extract goroutine info
  const goroutineMatch = errorText.match(/goroutine (\d+) \[(.+)\]/);
  if (goroutineMatch) {
    context.push(`\nGoroutine ${goroutineMatch[1]} state: ${goroutineMatch[2]}`);
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'go',
  name: 'Go Error Analyzer',
};
