/**
 * Python error plugin.
 * Provides enhanced context for Python error messages.
 */

const PYTHON_ERRORS = {
  TypeError: {
    description: 'A type mismatch error — an operation was applied to the wrong type.',
    commonCauses: [
      'Adding a string and an integer without conversion',
      'Calling a non-callable object',
      'Wrong number of arguments to a function',
    ],
  },
  ValueError: {
    description: 'A value error — the type is correct but the value is inappropriate.',
    commonCauses: [
      'Converting an invalid string to int/float',
      'Invalid arguments to math functions',
      'Unpacking wrong number of values',
    ],
  },
  NameError: {
    description: 'A name was used that doesn\'t exist in the current scope.',
    commonCauses: [
      'Typo in variable name',
      'Using a variable before defining it',
      'Missing import statement',
    ],
  },
  ImportError: {
    description: 'A module or name could not be imported.',
    commonCauses: [
      'Module not installed (pip install needed)',
      'Wrong module name',
      'Circular imports',
    ],
  },
  ModuleNotFoundError: {
    description: 'The specified module does not exist.',
    commonCauses: [
      'Package not installed',
      'Virtual environment not activated',
      'Typo in module name',
    ],
  },
  AttributeError: {
    description: 'An attribute was accessed that doesn\'t exist on the object.',
    commonCauses: [
      'Typo in attribute/method name',
      'Object is None when you expected something else',
      'Using wrong type of object',
    ],
  },
  KeyError: {
    description: 'A dictionary key was not found.',
    commonCauses: [
      'Typo in dictionary key',
      'Key doesn\'t exist in the dict',
      'Using the wrong variable as key',
    ],
  },
  IndexError: {
    description: 'A list/sequence index is out of range.',
    commonCauses: [
      'Accessing an empty list',
      'Off-by-one error in loop',
      'List is shorter than expected',
    ],
  },
  SyntaxError: {
    description: 'Invalid Python syntax was encountered.',
    commonCauses: [
      'Missing colon after if/for/def/class',
      'Mismatched parentheses or brackets',
      'Invalid string formatting',
    ],
  },
  IndentationError: {
    description: 'Inconsistent or incorrect indentation.',
    commonCauses: [
      'Mixing tabs and spaces',
      'Wrong indentation level',
      'Missing indented block after colon',
    ],
  },
  FileNotFoundError: {
    description: 'A file or directory was not found.',
    commonCauses: [
      'Wrong file path',
      'File doesn\'t exist yet',
      'Wrong working directory',
    ],
  },
  ZeroDivisionError: {
    description: 'Division or modulo by zero was attempted.',
    commonCauses: [
      'Dividing by a variable that is zero',
      'Missing zero-check guard',
    ],
  },
};

/**
 * Extract context from a Python error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzePython(errorText) {
  const context = [];

  // Extract error type
  const errorTypeMatch = errorText.match(/^(\w+Error|\w+Exception|\w+Warning):/m);
  if (errorTypeMatch) {
    const errorType = errorTypeMatch[1];
    const info = PYTHON_ERRORS[errorType];

    if (info) {
      context.push(`Error Type: ${errorType}`);
      context.push(`Description: ${info.description}`);
      context.push(`Common causes:`);
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
    }
  }

  // Extract file and line info from traceback
  const tracebackLines = errorText.match(/File "([^"]+)", line (\d+)(?:, in (.+))?/g);
  if (tracebackLines) {
    context.push('\nTraceback locations:');
    tracebackLines.forEach(line => {
      const match = line.match(/File "([^"]+)", line (\d+)(?:, in (.+))?/);
      if (match) {
        if (match[3]) {
          context.push(`  - ${match[1]}:${match[2]} in ${match[3]}`);
        } else {
          context.push(`  - ${match[1]}:${match[2]}`);
        }
      }
    });
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'python',
  name: 'Python Error Analyzer',
};
