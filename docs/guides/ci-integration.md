# CI Integration Guide

**Integrate ErrPilot into your CI/CD workflows.**

---

## Table of Contents

- [Overview](#overview)
- [GitHub Actions](#github-actions)
- [CI Mode](#ci-mode)
- [Other CI Platforms](#other-ci-platforms)
- [Best Practices](#best-practices)
- [Examples](#examples)

---

## Overview

ErrPilot is designed for CI integration with:

- **CI-native annotations** — Inline error annotations
- **Exit codes** — Fail CI on errors
- **JSON output** — Programmatic processing
- **Batch processing** — Analyze multiple logs
- **Environment variables** — Secure API key configuration

---

## GitHub Actions

### Basic Workflow

Create `.github/workflows/errpilot.yml`:

```yaml
name: ErrPilot Analysis

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install ErrPilot
        run: npm install -g errpilot

      - name: Configure ErrPilot
        run: |
          errpilot config set provider openai
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}

      - name: Run Tests and Analyze
        run: |
          npm test 2>&1 | errpilot --ci
```

### With Build Analysis

```yaml
name: Build Analysis

on: [push, pull_request]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install dependencies
        run: npm ci

      - name: Install ErrPilot
        run: npm install -g errpilot

      - name: Build and analyze
        run: |
          npm run build 2>&1 | errpilot --ci
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### With Fix Mode

```yaml
name: Auto-Fix

on:
  pull_request:
    branches: [main]

jobs:
  fix:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4

      - name: Install ErrPilot
        run: npm install -g errpilot

      - name: Configure
        run: |
          errpilot config set provider openai
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}

      - name: Try to build
        run: npm run build 2>&1 | tee build.log || true

      - name: Generate fix
        run: |
          errpilot fix build.log --diff-only > fix.patch || true

      - name: Upload patch
        uses: actions/upload-artifact@v4
        with:
          name: fix-patch
          path: fix.patch
```

### Multiple Error Logs

```yaml
name: Batch Analysis

on: [push]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4

      - name: Install ErrPilot
        run: npm install -g errpilot

      - name: Configure
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        run: errpilot config set provider openai

      - name: Run tests and lint
        run: |
          npm test 2>&1 | tee test.log || true
          npm run lint 2>&1 | tee lint.log || true

      - name: Analyze all errors
        run: |
          errpilot batch test.log lint.log --ci --summary-only
```

---

## CI Mode

### Enable CI Mode

Use `--ci` (optionally with `--ci-provider`) for CI-native annotations:

```bash
errpilot --ci "TypeError: x is not a function"
errpilot run --ci npm test
errpilot batch build.log --ci
```

### CI Mode Features

- **Annotations** — Inline GitHub error annotations
- **Exit codes** — Returns 1 on errors
- **Compact output** — Minimal output for CI logs

### Example Output

```
::error file=src/app.py,line=42::Error detected — TypeError: x is not a function
```

---

## Other CI Platforms

### GitLab CI

```yaml
# .gitlab-ci.yml
stages:
  - analyze

analyze:
  stage: analyze
  image: node:20
  script:
    - npm install -g errpilot
    - errpilot config set provider openai
    - npm test 2>&1 | errpilot --ci || true
  variables:
    OPENAI_API_KEY: $OPENAI_API_KEY
```

### CircleCI

```yaml
# .circleci/config.yml
version: 2.1

jobs:
  analyze:
    docker:
      - image: node:20
    steps:
      - checkout
      - run:
          name: Install ErrPilot
          command: npm install -g errpilot
      - run:
          name: Configure
          command: errpilot config set provider openai
      - run:
          name: Analyze
          command: npm test 2>&1 | errpilot --ci || true
```

### Jenkins

```groovy
pipeline {
    agent any
    environment {
        OPENAI_API_KEY = credentials('openai-api-key')
    }
    stages {
        stage('Analyze') {
            steps {
                sh 'npm install -g errpilot'
                sh 'errpilot config set provider openai'
                sh 'npm test 2>&1 | errpilot --ci || true'
            }
        }
    }
}
```

---

## Best Practices

### Secure API Keys

Always use secrets:

```yaml
env:
  OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Use Local Providers for CI

For cost savings, consider Ollama with self-hosted runners:

```yaml
jobs:
  analyze:
    runs-on: self-hosted
    steps:
      - name: Configure Ollama
        run: |
          errpilot config set provider ollama
          errpilot config set ollamaModel qwen3.5:4b
```

### Limit Analysis

For large logs, limit errors:

```bash
errpilot batch build.log --max-errors 10 --ci
```

### Use Summary Mode

For cleaner CI output:

```bash
errpilot batch build.log --summary-only --ci
```

### Cache Dependencies

Cache ErrPilot installation:

```yaml
- uses: actions/cache@v4
  with:
    path: ~/.npm
    key: ${{ runner.os }}-npm-${{ hashFiles('**/package-lock.json') }}
```

---

## Examples

### TypeScript Project

```yaml
name: TypeScript Analysis

on: [pull_request]

jobs:
  typecheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'

      - run: npm ci
      - run: npm install -g errpilot

      - name: Typecheck and analyze
        run: |
          npx tsc --noEmit 2>&1 | errpilot --ci || true
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Python Project

```yaml
name: Python Analysis

on: [push]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - run: pip install -r requirements.txt
      - run: pip install errpilot

      - name: Test and analyze
        run: |
          pytest 2>&1 | errpilot --ci || true
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Rust Project

```yaml
name: Rust Analysis

on: [pull_request]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-action@stable

      - run: cargo install errpilot
      - run: cargo build 2>&1 | errpilot --ci || true
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Multi-Step Pipeline

```yaml
name: Full Analysis

on: [push]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4

      - run: npm ci
      - run: npm install -g errpilot

      - name: Configure
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        run: errpilot config set provider openai

      - name: Lint
        run: npm run lint 2>&1 | tee lint.log || true

      - name: Test
        run: npm test 2>&1 | tee test.log || true

      - name: Build
        run: npm run build 2>&1 | tee build.log || true

      - name: Analyze all errors
        run: |
          errpilot batch lint.log test.log build.log --ci --summary-only
```

---

## Environment Variables

| Variable | Provider |
|----------|----------|
| `OPENAI_API_KEY` | OpenAI |
| `ANTHROPIC_API_KEY` | Anthropic |
| `GOOGLE_API_KEY` | Google |
| `MISTRAL_API_KEY` | Mistral |
| `DASHSCOPE_API_KEY` | Alibaba |
| `DEEPSEEK_API_KEY` | DeepSeek |
| `NVIDIA_API_KEY` | NVIDIA |
| `ERRPILOT_API_KEY` | OpenAI-Compatible |

---

## Troubleshooting

### Annotations Not Showing

Ensure `--ci` flag is used:

```bash
errpilot --ci "error"
```

### API Key Not Found

Verify secrets are configured:

```yaml
env:
  OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Timeout

Increase timeout for large logs:

```bash
errpilot batch build.log --ci --max-errors 5
```

---

## Related Documentation

- [CLI Reference](../cli-reference.md) — All command-line options
- [Batch Command](../commands/batch.md) — Batch processing
- [Configuration Guide](../configuration.md) — Provider setup

---

<div align="center">

**Ready for CI?** [Explore provider setup](provider-setup.md) for configuration 🚀

</div>
