/**
 * JavaScript/Node.js error plugin.
 * Provides enhanced context for JS/Node error messages.
 */

const JS_ERRORS = {
  TypeError: {
    description: 'An operation was performed on a value of the wrong type.',
    commonCauses: [
      'Calling undefined as a function',
      'Accessing property of null/undefined',
      'Using wrong argument types',
    ],
  },
  ReferenceError: {
    description: 'A variable was referenced that doesn\'t exist.',
    commonCauses: [
      'Typo in variable name',
      'Variable not declared (missing let/const/var)',
      'Accessing variable outside its scope',
    ],
  },
  SyntaxError: {
    description: 'Invalid JavaScript syntax.',
    commonCauses: [
      'Missing closing bracket/parenthesis',
      'Unexpected token (wrong character)',
      'Invalid JSON parsing',
    ],
  },
  RangeError: {
    description: 'A value is out of its allowed range.',
    commonCauses: [
      'Infinite recursion (Maximum call stack size)',
      'Invalid array length',
      'Invalid date',
    ],
  },
  URIError: {
    description: 'A URI handling function was used incorrectly.',
    commonCauses: [
      'Invalid characters in decodeURIComponent',
      'Malformed URI',
    ],
  },
};

const NODE_ERRORS = {
  MODULE_NOT_FOUND: {
    description: 'A required module could not be found.',
    commonCauses: [
      'Package not installed (run npm install)',
      'Wrong module path',
      'Missing file extension in import',
    ],
  },
  ERR_MODULE_NOT_FOUND: {
    description: 'An ESM module could not be found.',
    commonCauses: [
      'Missing file extension in import (ESM requires .js)',
      'Package not installed',
      'Wrong import path',
    ],
  },
  ENOENT: {
    description: 'File or directory not found.',
    commonCauses: [
      'Wrong file path',
      'File doesn\'t exist',
      'Wrong working directory',
    ],
  },
  ECONNREFUSED: {
    description: 'Connection was refused by the target server.',
    commonCauses: [
      'Server not running',
      'Wrong port number',
      'Firewall blocking the connection',
    ],
  },
  EADDRINUSE: {
    description: 'The address/port is already in use.',
    commonCauses: [
      'Another process is using the same port',
      'Previous instance didn\'t shut down properly',
    ],
  },
};

/**
 * Extract context from a JavaScript/Node error message.
 * @param {string} errorText - Raw error text
 * @returns {string|null} Enhanced context or null
 */
export function analyzeJavaScript(errorText) {
  const context = [];

  // Check for standard JS errors
  const jsErrorMatch = errorText.match(/^(TypeError|ReferenceError|SyntaxError|RangeError|URIError):/m);
  if (jsErrorMatch) {
    const errorType = jsErrorMatch[1];
    const info = JS_ERRORS[errorType];
    if (info) {
      context.push(`Error Type: ${errorType}`);
      context.push(`Description: ${info.description}`);
      context.push('Common causes:');
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
    }
  }

  // Check for Node.js error codes
  for (const [code, info] of Object.entries(NODE_ERRORS)) {
    if (errorText.includes(code)) {
      context.push(`\nNode.js Error Code: ${code}`);
      context.push(`Description: ${info.description}`);
      context.push('Common causes:');
      info.commonCauses.forEach(c => context.push(`  - ${c}`));
      break;
    }
  }

  // Extract stack trace locations
  const stackLines = errorText.match(/^\s*at\s+.*$/gm);
  if (stackLines) {
    context.push('\nStack trace locations:');
    stackLines.slice(0, 5).forEach(line => {
      const matchWithFn = line.match(/^\s*at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)/);
      const matchWithoutFn = line.match(/^\s*at\s+(.+?):(\d+):(\d+)/);
      if (matchWithFn) {
        context.push(`  - ${matchWithFn[2]}:${matchWithFn[3]}:${matchWithFn[4]} in ${matchWithFn[1].trim()}`);
      } else if (matchWithoutFn) {
        context.push(`  - ${matchWithoutFn[1]}:${matchWithoutFn[2]}:${matchWithoutFn[3]}`);
      }
    });
  }

  return context.length > 0 ? context.join('\n') : null;
}

export const meta = {
  language: 'javascript',
  name: 'JavaScript/Node.js Error Analyzer',
};
