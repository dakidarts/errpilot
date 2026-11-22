# Contributing to ErrPilot

**Thank you for contributing to ErrPilot!** 🚀

This comprehensive guide covers everything you need to know to contribute effectively — from setting up your development environment to submitting pull requests, adding providers, creating language plugins, and improving documentation.

---

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [How to Contribute](#how-to-contribute)
- [Adding a Provider](#adding-a-provider)
- [Adding a Language Plugin](#adding-a-language-plugin)
- [Prompt Template Registry](#prompt-template-registry)
- [Documentation](#documentation)
- [Testing](#testing)
- [Code Style](#code-style)
- [Pull Request Guidelines](#pull-request-guidelines)
- [Release Process](#release-process)
- [Questions?](#questions)

---

## Code of Conduct

### Our Pledge

We are committed to providing a welcoming and inspiring community for all. Please be respectful and constructive in your interactions.

### Our Standards

**Examples of positive behavior:**
- Using welcoming and inclusive language
- Being respectful of differing viewpoints
- Gracefully accepting constructive criticism
- Focusing on what is best for the community

**Examples of unacceptable behavior:**
- Harassment or discrimination
- Trolling or insulting comments
- Publishing others' private information
- Other conduct inappropriate in a professional setting

---

## Getting Started

### Prerequisites

- **Node.js** 22.0.0 or higher
- **npm** (comes with Node.js)
- **Git** for version control
- **Ollama** (optional, for local testing)

### Fork and Clone

```bash
# Fork the repository on GitHub, then clone:
git clone https://github.com/YOUR_USERNAME/errpilot.git
cd errpilot

# Add upstream remote for syncing
git remote add upstream https://github.com/dakidarts/errpilot.git
```

### Install Dependencies

```bash
# Install root dependencies
npm install

# Install CLI package dependencies
npm install --workspace packages/cli-node
```

### Verify Setup

```bash
# Run the CLI locally
node packages/cli-node/bin/errpilot.js --help

# Run tests
npm test
```

---

## Development Setup

### Environment Configuration

Create a `.env` file for local testing:

```bash
# .env (not committed to git)
OPENAI_API_KEY=sk-your-test-key
ANTHROPIC_API_KEY=sk-ant-your-test-key
```

### Configure for Development

```bash
# Set up local development config
node packages/cli-node/bin/errpilot.js config set provider ollama
node packages/cli-node/bin/errpilot.js config set ollamaHost http://localhost:11434
node packages/cli-node/bin/errpilot.js config set ollamaModel qwen3.5:4b
```

### Useful Development Commands

```bash
# Run CLI with help
node packages/cli-node/bin/errpilot.js --help

# Test error analysis
node packages/cli-node/bin/errpilot.js "TypeError: x is not a function"

# Test with dry-run (no API call)
node packages/cli-node/bin/errpilot.js --dry-run "TypeError"

# Run tests
npm test

# Run specific test file
node --test test/specific-test.js
```

---

## Project Structure

```
errpilot/
├── packages/
│   ├── cli-node/           # Main Node.js CLI
│   │   ├── bin/            # CLI entry point
│   │   ├── src/            # Source code
│   │   │   ├── providers/  # Provider implementations
│   │   │   ├── plugins/    # Language plugins
│   │   │   └── ...
│   │   └── test/           # Tests
│   └── cli-python/         # Python CLI
├── docs/                   # Documentation
│   ├── commands/           # Command-specific docs
│   └── guides/             # How-to guides
├── prompts/                # Prompt templates
├── plugins/                # External plugins directory
├── .github/                # GitHub Actions workflows
└── CONTRIBUTING.md         # This file
```

### Key Files

| File | Description |
|------|-------------|
| `packages/cli-node/bin/errpilot.js` | Main CLI entry point |
| `packages/cli-node/src/engine.js` | Core analysis engine |
| `packages/cli-node/src/providers/presets.js` | Provider definitions |
| `packages/cli-node/src/plugins/index.js` | Plugin registry |
| `docs/` | All documentation |

---

## How to Contribute

### Ways to Contribute

1. **Bug Reports** — Report issues with clear reproduction steps
2. **Bug Fixes** — Fix existing issues
3. **New Features** — Add providers, plugins, or CLI features
4. **Documentation** — Improve or add documentation
5. **Tests** — Add or improve test coverage
6. **Community** — Help others in issues and discussions

### Contribution Flow

```
1. Find or create an issue
2. Fork the repository
3. Create a feature branch
4. Make your changes
5. Test your changes
6. Submit a pull request
7. Address review feedback
8. Merge!
```

### Branch Naming

Use descriptive branch names:

```bash
# Good
git checkout -b feature/add-mistral-provider
git checkout -b fix/python-plugin-traceback
git checkout -b docs/update-ci-guide

# Avoid
git checkout -b patch-1
git checkout -b my-branch
```

---

## Adding a Provider

Providers enable ErrPilot to work with different LLM APIs.

### When to Add a Provider

Add a provider if:
- It's a popular LLM platform
- It has a stable API
- It's not already supported via OpenAI-compatible mode

### Step 1: Check OpenAI Compatibility

Many providers are OpenAI-compatible. Check first:

```bash
# Test with OpenAI-compatible provider
errpilot --provider compat \
  --base-url https://api.example.com/v1 \
  --api-key your-key \
  --model model-name \
  "test error"
```

If it works, you only need to add a preset (Step 2).

### Step 2: Add Provider Preset

Update `packages/cli-node/src/providers/presets.js`:

```javascript
export const providerPresets = [
  // ... existing providers
  {
    id: 'mistral',
    label: 'Mistral AI',
    type: 'openai_compat',  // or 'anthropic', 'google', 'ollama'
    baseUrl: 'https://api.mistral.ai/v1',
    apiKeyEnv: 'MISTRAL_API_KEY',
    apiKeyConfig: 'mistralKey',
    modelConfig: 'mistralModel',
    models: [
      'mistral-small-latest',
      'mistral-medium-latest',
      'mistral-large-latest',
    ],
  },
];
```

### Step 3: Add Provider Implementation (If Needed)

For non-standard providers, create a new file in `packages/cli-node/src/providers/`:

```javascript
// packages/cli-node/src/providers/mistral.js
import { getConfig } from '../config.js';

export async function createMistralClient(options) {
  const apiKey = options.apiKey || getConfig('mistralKey') || process.env.MISTRAL_API_KEY;
  const model = options.model || getConfig('mistralModel') || 'mistral-medium-latest';
  
  // Implementation
}

export async function analyzeWithMistral(errorText, options) {
  const client = await createMistralClient(options);
  // ... analysis logic
}
```

### Step 4: Update Documentation

Add the provider to:

- `docs/configuration.md` — Provider table
- `docs/guides/provider-setup.md` — Setup instructions
- `docs/index.md` — Provider list
- `docs/commands/providers.md` — Provider documentation

### Step 5: Test the Provider

```bash
# Smoke test
node packages/cli-node/bin/errpilot.js --provider mistral --dry-run "TypeError"

# Full test with API
node packages/cli-node/bin/errpilot.js --provider mistral "TypeError: x is not a function"

# Provider doctor
node packages/cli-node/bin/errpilot.js providers doctor --provider mistral
```

### Provider Checklist

- [ ] Provider preset added to `presets.js`
- [ ] Provider implementation (if needed)
- [ ] Environment variable documented
- [ ] Configuration keys documented
- [ ] Documentation updated
- [ ] Tests pass
- [ ] Smoke test successful

---

## Adding a Language Plugin

Plugins enhance error analysis for specific programming languages.

### When to Add a Plugin

Add a plugin if:
- The language has unique error formats
- Language-specific context improves analysis
- The language has significant usage

### Step 1: Create Plugin File

Create `packages/cli-node/src/plugins/<language>.js`:

```javascript
/**
 * Python Language Plugin
 * Analyzes Python tracebacks and error messages
 */

/**
 * Analyze Python error text
 * @param {string} errorText - The error message to analyze
 * @returns {string|null} Enhanced context or null if not applicable
 */
export function analyzePython(errorText) {
  // Check if this looks like a Python error
  if (!isPythonError(errorText)) {
    return null;
  }

  // Extract traceback information
  const traceback = extractTraceback(errorText);
  
  // Extract error type and message
  const errorType = extractErrorType(errorText);
  const errorMessage = extractErrorMessage(errorText);

  // Build enhanced context
  return buildEnhancedContext({ traceback, errorType, errorMessage });
}

/**
 * Plugin metadata
 */
export const meta = {
  language: 'python',
  name: 'Python Analyzer',
  version: '1.0.0',
  patterns: [
    /Traceback \(most recent call last\)/,
    /File "[^"]+", line \d+/,
    /^[A-Za-z]+Error:/,
  ],
};

// Helper functions
function isPythonError(text) {
  return meta.patterns.some(pattern => pattern.test(text));
}

function extractTraceback(text) {
  // Implementation
}

function extractErrorType(text) {
  // Implementation
}

function extractErrorMessage(text) {
  // Implementation
}

function buildEnhancedContext(info) {
  return `Python Error Analysis:
- Error Type: ${info.errorType}
- Message: ${info.errorMessage}
- Location: ${info.traceback.file}:${info.traceback.line}
- Common Causes:
  1. ...
  2. ...
- Suggested Fixes:
  - ...`;
}
```

### Step 2: Register Plugin

Update `packages/cli-node/src/plugins/index.js`:

```javascript
import { analyzePython, meta as pythonMeta } from './python.js';

export function listPlugins() {
  return [
    // ... existing plugins
    pythonMeta,
  ];
}

export function analyzeError(errorText) {
  // Try Python plugin first
  const pythonResult = analyzePython(errorText);
  if (pythonResult) return pythonResult;
  
  // ... try other plugins
  return null;
}
```

### Step 3: Add Tests

Create `test/plugins/python.test.js`:

```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { analyzePython, meta } from '../../src/plugins/python.js';

describe('Python Plugin', () => {
  describe('meta', () => {
    it('should have correct metadata', () => {
      assert.strictEqual(meta.language, 'python');
      assert.strictEqual(typeof meta.name, 'string');
    });
  });

  describe('analyzePython', () => {
    it('should detect Python traceback', () => {
      const error = 'Traceback (most recent call last):\n  File "app.py", line 42';
      const result = analyzePython(error);
      assert.ok(result !== null);
      assert.ok(result.includes('Python'));
    });

    it('should detect Python error type', () => {
      const error = 'TypeError: unsupported operand type(s)';
      const result = analyzePython(error);
      assert.ok(result !== null);
    });

    it('should return null for non-Python errors', () => {
      const error = 'error[E0382]: borrow of moved value';
      const result = analyzePython(error);
      assert.strictEqual(result, null);
    });

    it('should extract line number from traceback', () => {
      const error = 'Traceback (most recent call last):\n  File "app.py", line 42, in <module>';
      const result = analyzePython(error);
      assert.ok(result.includes('42'));
    });
  });
});
```

### Step 4: Update Documentation

Add the language to:

- `docs/index.md` — Built-in plugins table
- `docs/commands/plugins.md` — Plugin documentation
- `docs/README.md` — Plugin list

### Plugin Best Practices

1. **Return null for non-matching errors** — Let other plugins try
2. **Be specific** — Match language-specific patterns accurately
3. **Extract structured data** — File, line, error type, message
4. **Provide context** — Common causes and fixes for the language
5. **Test edge cases** — Various error formats
6. **Keep it fast** — Avoid expensive operations

### Plugin Checklist

- [ ] Plugin file created
- [ ] Plugin registered in index.js
- [ ] Tests added and passing
- [ ] Documentation updated
- [ ] Tested with real errors
- [ ] Returns null for non-matching errors

---

## Prompt Template Registry

Prompt templates guide the LLM's analysis for different frameworks.

### Directory Structure

```
prompts/
├── react.md          # React-specific prompts
├── django.md         # Django-specific prompts
├── express.md        # Express.js prompts
└── ...
```

### Template Format

Create `prompts/<framework>.md`:

```markdown
# <Framework Name> Error Analysis

## Error Patterns

Common error formats:
```
<example error format>
```

## Fix Heuristics

1. First check: ...
2. Common cause: ...
3. Solution pattern: ...

## Gotchas

- Watch out for: ...
- Common mistake: ...

## Example Analysis

Input:
```
<example error>
```

Expected output structure:
```
<example analysis>
```
```

### Template Guidelines

- **Keep it concise** — Under 500 words
- **Focus on patterns** — What makes this framework unique
- **Include examples** — Real error and analysis
- **List gotchas** — Common pitfalls

---

## Documentation

### Documentation Standards

1. **Clear headings** — Use descriptive titles
2. **Code examples** — Show actual commands and output
3. **Tables** — Use for options and comparisons
4. **Links** — Cross-reference related docs
5. **Consistent style** — Follow existing documentation

### Documentation Checklist

- [ ] Spelling and grammar checked
- [ ] Code examples tested
- [ ] Links verified
- [ ] Consistent formatting
- [ ] Screenshots if helpful
- [ ] Related docs linked

### Adding Documentation

1. Create file in appropriate directory (`docs/`, `docs/commands/`, `docs/guides/`)
2. Add to navigation in `docs/index.md` and `docs/README.md`
3. Link from related documents
4. Test all links and code examples

---

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run specific test file
node --test test/plugins.test.js

# Run with coverage (if configured)
npm run test:coverage
```

### Writing Tests

```javascript
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { analyzeError } from '../src/engine.js';

describe('Engine', () => {
  describe('analyzeError', () => {
    it('should analyze a simple error', async () => {
      const error = 'TypeError: x is not a function';
      const result = await analyzeError(error);
      assert.ok(result.raw.includes('TypeError'));
    });

    it('should handle empty input', async () => {
      const result = await analyzeError('');
      assert.ok(result.raw.includes('no error'));
    });
  });
});
```

### Test Guidelines

- **Test edge cases** — Empty input, malformed errors
- **Test with real errors** — Use actual compiler/runtime output
- **Mock external services** — Don't call real APIs in tests
- **Keep tests fast** — Tests should complete quickly

---

## Code Style

### JavaScript Style Guide

- **ES Modules** — Use `import`/`export`
- **No var** — Use `const` and `let`
- **Async/await** — For asynchronous code
- **JSDoc** — Document functions
- **Descriptive names** — Clear variable and function names

### Example

```javascript
/**
 * Analyze an error message with the configured LLM
 * @param {string} errorText - Error message to analyze
 * @param {object} options - Analysis options
 * @param {string} [options.provider] - LLM provider override
 * @param {string} [options.model] - Model override
 * @returns {Promise<{raw: string, formatted: string, meta: object}>}
 */
export async function analyzeError(errorText, options = {}) {
  const provider = options.provider || getConfig('provider') || 'ollama';
  const model = options.model || getDefaultModel(provider);
  
  if (!errorText || !errorText.trim()) {
    throw new Error('Error text is required');
  }
  
  // ... implementation
}
```

### Code Review Checklist

- [ ] Code follows style guide
- [ ] Functions are documented
- [ ] Error handling is present
- [ ] No console.log in production code
- [ ] Variables are properly scoped

---

## Pull Request Guidelines

### Before Submitting

1. **Update your branch**
   ```bash
   git fetch upstream
   git rebase upstream/main
   ```

2. **Run tests**
   ```bash
   npm test
   ```

3. **Test manually**
   ```bash
   node packages/cli-node/bin/errpilot.js --help
   node packages/cli-node/bin/errpilot.js "test error"
   ```

4. **Check documentation**
   - Docs updated for new features
   - Links work
   - Code examples tested

### PR Title

Use clear, descriptive titles:

```
# Good
feat: Add Mistral AI provider support
fix: Python plugin correctly extracts line numbers
docs: Update CI integration guide with examples
test: Add tests for batch command

# Avoid
Add provider
Fix bug
Update docs
```

### PR Description Template

```markdown
## Description
Brief description of changes.

## Related Issue
Fixes #123

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Documentation update
- [ ] Test update
- [ ] Refactoring

## Testing
- [ ] Tests pass
- [ ] Manual testing completed
- [ ] Documentation tested

## Screenshots (if applicable)
Add screenshots for UI changes.

## Checklist
- [ ] Code follows style guide
- [ ] Tests added/updated
- [ ] Documentation updated
- [ ] No breaking changes (or documented)
```

### Review Process

1. **Automated checks** — CI runs tests
2. **Maintainer review** — Code and design review
3. **Address feedback** — Make requested changes
4. **Approval** — PR is approved
5. **Merge** — Changes are merged

### After Merge

- Delete your branch
- Celebrate! 🎉

---

## Release Process

Releases are managed by maintainers.

### Version Numbering

ErrPilot follows [Semantic Versioning](https://semver.org/):

- **MAJOR** — Breaking changes
- **MINOR** — New features (backward compatible)
- **PATCH** — Bug fixes (backward compatible)

### Release Checklist (Maintainers)

- [ ] All PRs merged
- [ ] CI passes for Node, Python, and the VS Code extension
- [ ] npm, PyPI, and VS Code extension versions match (`npm run check:versions`)
- [ ] npm, PyPI, and VS Code package artifacts build and pass package checks
- [ ] Documentation updated for all three distributions
- [ ] CHANGELOG updated
- [ ] Release tag matches the package versions (`npm run check:versions -- --tag vX.Y.Z`)
- [ ] Confirm registry and publisher credentials are ready
- [ ] Create and push the release tag (the release workflow publishes to npm, PyPI, and the VS Code Marketplace)
- [ ] GitHub release created

---

## Questions?

### Getting Help

- **GitHub Issues** — Bug reports and feature requests
- **GitHub Discussions** — Questions and ideas
- **Documentation** — Check existing docs first

### Common Questions

**Q: How do I test without API costs?**
A: Use Ollama for local testing or the `--dry-run` flag.

**Q: Can I contribute without coding?**
A: Yes! Documentation, bug reports, and community help are valuable.

**Q: How long does review take?**
A: Typically 1-7 days depending on complexity.

---

## License

By contributing to ErrPilot, you agree that your contributions will be licensed under the [MIT License](LICENSE).

---

<div align="center">

**Ready to contribute?**

[View Open Issues](https://github.com/dakidarts/errpilot/issues) · [Fork the Repo](https://github.com/dakidarts/errpilot/fork)

Thank you for helping make ErrPilot better! 🚀

</div>
