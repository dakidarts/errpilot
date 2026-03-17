/**
 * Rust error plugin.
 * Provides enhanced context for Rust compiler errors.
 */

const RUST_ERROR_CATEGORIES = {
  borrowChecker: {
    patterns: [
      /cannot borrow .* as mutable/,
      /borrowed value does not live long enough/,
      /cannot move out of/,
      /move occurs because/,
      /does not live long enough/,
    ],
    description: 'Borrow checker error — Rust is enforcing its ownership rules.',
    tips: [
      'Consider using .clone() if performance is not critical',
      'Use references (&/&mut) instead of moving values',
      'Check if you need to restructure ownership',
      'Consider using Rc<T> or Arc<T> for shared ownership',
    ],
  },
  lifetimes: {
    patterns: [
      /lifetime .* required/,
      /missing lifetime specifier/,
      /explicit lifetime required/,
    ],
    description: 'Lifetime annotation error — the compiler needs help understanding how long references live.',
    tips: [
      'Add lifetime parameters to your function signature',
      'Consider if you can return an owned value instead',
      'Use \'static lifetime for values that live forever',
    ],
  },
  types: {
    patterns: [
      /mismatched types/,
      /expected .*, found/,
      /the trait .* is not implemented/,
    ],
    description: 'Type mismatch — the types don\'t match what was expected.',
    tips: [
      'Check the function signature for expected types',
      'Use .into() or .from() for type conversions',
      'Implement the required trait for your type',
    ],
  },
  modules: {
    patterns: [
      /unresolved import/,
      /cannot find .* in/,
      /no .* named .* found/,
    ],
    description: 'Module/import error — a module or item could not be found.',
    tips: [
      'Check for typos in the module path',
      'Make sure the item is public (pub)',
      'Verify the dependency is in Cargo.toml',
    ],
  },
};

/**
 * Extract context from a Rust error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeRust(errorText) {
  const context = [];

  // Extract error code
  const errorCodeMatch = errorText.match(/error\[E(\d{4})\]/);
  if (errorCodeMatch) {
    context.push(`Rust Error Code: E${errorCodeMatch[1]}`);
    context.push(`Lookup: https://doc.rust-lang.org/error_codes/E${errorCodeMatch[1]}.html`);
  }

  // Check error categories
  for (const [category, info] of Object.entries(RUST_ERROR_CATEGORIES)) {
    for (const pattern of info.patterns) {
      if (pattern.test(errorText)) {
        context.push(`\nCategory: ${category}`);
        context.push(`Description: ${info.description}`);
        context.push('Tips:');
        info.tips.forEach(t => context.push(`  - ${t}`));
        break;
      }
    }
  }

  // Extract file locations
  const fileMatches = errorText.match(/--> (.+):(\d+):(\d+)/g);
  if (fileMatches) {
    context.push('\nLocations:');
    fileMatches.forEach(m => {
      const match = m.match(/--> (.+):(\d+):(\d+)/);
      if (match) {
        context.push(`  - ${match[1]}:${match[2]}:${match[3]}`);
      }
    });
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'rust',
  name: 'Rust Error Analyzer',
};
