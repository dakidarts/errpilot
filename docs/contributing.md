# Contributing to ErrPilot

**Welcome! We'd love your contributions to ErrPilot.**

This guide covers how to contribute plugins, bug fixes, documentation improvements, and more.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Contributing Plugins](#contributing-plugins)
- [Bug Reports](#bug-reports)
- [Pull Requests](#pull-requests)
- [Documentation](#documentation)
- [Code Style](#code-style)
- [Testing](#testing)

---

## Getting Started

### 1. Fork the Repository

```bash
# Fork on GitHub, then clone
git clone https://github.com/YOUR_USERNAME/errpilot.git
cd errpilot
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Create a Branch

```bash
git checkout -b my-feature-branch
```

---

## Contributing Plugins

Plugins enhance ErrPilot's error analysis for specific languages.

### When to Create a Plugin

Create a plugin if:

- You have a language not yet supported
- You want to improve error analysis for a language
- You have language-specific error parsing logic

### Plugin Structure

Create a file in `packages/cli-node/src/plugins/`:

```javascript
// packages/cli-node/src/plugins/myLanguage.js

/**
 * Analyze errors for MyLanguage
 * @param {string} errorText - The error message to analyze
 * @returns {string|null} Enhanced context or null if not applicable
 */
export function analyzeMyLanguage(errorText) {
  // Check if this is a MyLanguage error
  if (!errorText.includes('MyLanguageError')) {
    return null;
  }

  // Extract relevant information
  const match = errorText.match(/line (\d+)/);
  const line = match ? match[1] : 'unknown';
  const file = errorText.match(/in ([\w.]+)/)?.[1] || 'unknown';

  // Return enhanced context
  return `MyLanguage Error Analysis:
- File: ${file}
- Line: ${line}
- Error Type: ${errorText.split(':')[0]}
- Common Causes:
  1. Type mismatch
  2. Undefined variable
  3. Syntax error
- Suggested Fixes:
  - Check variable types
  - Verify imports
  - Run linter`;
}

export const meta = {
  language: 'mylanguage',
  name: 'My Language Analyzer',
  version: '1.0.0',
};
```

### Register the Plugin

Update `packages/cli-node/src/plugins/index.js`:

```javascript
import { analyzeMyLanguage, meta as myLanguageMeta } from './myLanguage.js';

export function listPlugins() {
  return [
    // ... existing plugins
    myLanguageMeta,
  ];
}

export function analyzeError(errorText) {
  // Try each plugin
  const result = analyzeMyLanguage(errorText);
  if (result) return result;
  
  // ... rest of analysis
  return null;
}
```

### Plugin Guidelines

1. **Return null for non-matching errors** — Let other plugins try
2. **Be specific** — Match language-specific error patterns
3. **Provide context** — Extract file, line, error type
4. **Suggest fixes** — Include common solutions
5. **Test thoroughly** — Ensure it works with real errors

### Test Your Plugin

```bash
# Test with sample errors
echo "MyLanguageError: something went wrong at line 42" | node bin/errpilot.js

# Run tests
npm test
```

### Submit Your Plugin

1. Add plugin file to `packages/cli-node/src/plugins/`
2. Register in `packages/cli-node/src/plugins/index.js`
3. Add tests in `packages/cli-node/test/`
4. Update documentation
5. Submit a pull request

---

## Bug Reports

### Before Reporting

- Check existing issues for duplicates
- Try the latest version
- Gather reproduction steps

### What to Include

- **Description** — What happened vs. expected
- **Steps to Reproduce** — Exact commands
- **Environment** — OS, Node version, ErrPilot version
- **Error Output** — Full error message
- **Configuration** — Provider, model (redact API keys)

### Example Bug Report

```markdown
## Description
ErrPilot hangs when analyzing large Rust error logs.

## Steps to Reproduce
1. Run `cargo build` with errors
2. Pipe to errpilot: `cargo build 2>&1 | errpilot`
3. CLI hangs for 2+ minutes

## Environment
- OS: macOS 14.0
- Node: v20.10.0
- ErrPilot: 1.0.0
- Provider: ollama
- Model: qwen3.5:4b

## Expected
Analysis within 30 seconds

## Actual
Hangs for 2+ minutes or times out
```

---

## Pull Requests

### Before Submitting

1. **Run tests** — `npm test`
2. **Lint code** — `npm run lint` (if available)
3. **Update docs** — Add/modify documentation
4. **Test manually** — Verify changes work

### PR Guidelines

1. **Clear title** — Describe the change
2. **Description** — Explain what and why
3. **Link issues** — Reference related issues
4. **Screenshots** — For UI changes
5. **Tests** — Include tests for new features

### Example PR Description

```markdown
## Description
Add Python plugin with improved traceback parsing.

## Changes
- New plugin: `packages/cli-node/src/plugins/python.js`
- Registered plugin in `index.js`
- Added tests in `test/plugins.test.js`

## Testing
- Tested with Python 3.11 tracebacks
- Verified with pytest output
- Tested with Django errors

## Related Issues
Fixes #42
```

---

## Documentation

### Documentation Files

- `docs/index.md` — Main documentation landing page
- `docs/getting-started.md` — Installation and quick start
- `docs/configuration.md` — Configuration reference
- `docs/cli-reference.md` — CLI options
- `docs/commands/` — Command-specific docs
- `docs/guides/` — How-to guides

### Documentation Guidelines

1. **Clear headings** — Use descriptive titles
2. **Code examples** — Show actual commands
3. **Screenshots** — For visual features
4. **Links** — Cross-reference related docs
5. **Consistent style** — Follow existing docs

---

## Code Style

### JavaScript Style

- Use ES modules (`import`/`export`)
- Use `const` and `let` (no `var`)
- Use async/await for async code
- Add JSDoc comments for functions
- Follow existing code formatting

### Example

```javascript
/**
 * Analyze an error message with LLM
 * @param {string} errorText - Error message to analyze
 * @param {object} options - Analysis options
 * @returns {Promise<object>} Analysis result
 */
export async function analyzeError(errorText, options = {}) {
  const provider = options.provider || 'ollama';
  const model = options.model || getDefaultModel(provider);
  
  // ... implementation
}
```

---

## Testing

### Run Tests

```bash
# Run all tests
npm test

# Run specific test file
node --test test/plugins.test.js
```

### Write Tests

```javascript
// test/plugins.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { analyzePython } from '../src/plugins/python.js';

describe('Python Plugin', () => {
  it('should detect Python traceback', () => {
    const error = 'Traceback (most recent call last):\n  File "app.py", line 42';
    const result = analyzePython(error);
    assert.ok(result !== null);
  });

  it('should return null for non-Python errors', () => {
    const error = 'TypeError: x is not a function';
    const result = analyzePython(error);
    assert.strictEqual(result, null);
  });
});
```

---

## Release Process

Releases are managed by maintainers. To request a release:

1. Ensure all changes are merged and CI passes for Node, Python, and the VS Code extension.
2. Update the shared version in the Node, Python, and VS Code manifests; verify it with `npm run check:versions`.
3. Update the changelogs and verify the npm, wheel, and VSIX artifacts.
4. Confirm registry and publisher credentials are ready.
5. After release approval, push a matching `vX.Y.Z` tag. The release workflow publishes to npm, PyPI, and the VS Code Marketplace.
6. Create the GitHub release with the changelog notes.

The `v*` tag workflow publishes directly. A manual workflow run defaults to dry-run mode; select live publishing only for an approved release.

---

## Community

- **GitHub Issues** — Bug reports and feature requests
- **Discussions** — Questions and ideas
- **Twitter** — [@dakidarts](https://twitter.com/dakidarts)

---

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

<div align="center">

**Ready to contribute?** [Fork the repo](https://github.com/dakidarts/errpilot/fork) and start coding! 🚀

</div>
