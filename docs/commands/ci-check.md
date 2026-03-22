# `errpilot ci-check` — Runtime-Aware CI Guardrail

**CI guardrail that fails on severe errors and optionally on recurring known patterns.**

---

## Synopsis

```bash
errpilot ci-check <inputs...> [options]
```

---

## Description

The `ci-check` command provides CI/CD quality gates:

- **Severity threshold** — Fail on critical/error/warning levels
- **Known pattern detection** — Fail on recurring fingerprints
- **AI grouping** — Semantic clustering for pattern matching
- **GitHub Annotations** — Emit workflow annotations
- **JSON output** — Structured results for automation

Use `ci-check` to:
- Block CI on severe runtime errors
- Detect recurring error patterns
- Integrate runtime monitoring into CI/CD
- Generate quality reports

---

## Usage

### Basic CI Check

```bash
# Check log files with severity threshold
errpilot ci-check logs/app.log logs/worker.log --severity error

# Check build output
errpilot ci-check build.log --severity critical

# Check with no-fail-known (only new errors fail)
errpilot ci-check build.log --no-fail-known
```

---

### With AI Grouping

```bash
# Enable semantic grouping for pattern detection
errpilot ci-check build.log --ai-group

# With custom thresholds
errpilot ci-check build.log --ai-group \
  --semantic-merge-threshold 0.8
```

---

### GitHub Actions Integration

```bash
# Emit CI-native annotations
errpilot ci-check build.log --ci

# Full CI mode
errpilot ci-check logs/*.log --severity error --ci --json > results.json
```

---

### JSON Output

```bash
# Structured JSON for CI parsing
errpilot ci-check build.log --json

# With severity filter
errpilot ci-check build.log --severity critical --json
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--severity <level>` | Threshold: `critical`, `error`, or `warning` | `error` |
| `--fail-known` / `--no-fail-known` | Fail on known recurring patterns | `--fail-known` |
| `--ai-group` | Use AI semantic grouping | Disabled |
| `--ai-group-max-events <n>` | Max events to enrich via AI | `6` |
| `--semantic-merge-threshold <n>` | Semantic merge threshold (0-1) | `0.74` |
| `--semantic-lexical-threshold <n>` | Lexical fallback threshold (0-1) | `0.62` |
| `--semantic-embedding-threshold <n>` | Embedding similarity floor (0-1) | `0.84` |
| `--provider-embeddings` | Use provider embeddings | Enabled |
| `--embedding-model <id>` | Embedding model override | Active model |
| `--embedding-cache-ttl-hours <n>` | Embedding cache TTL | `24` |
| `--embedding-cache-max <n>` | Embedding cache max entries | `400` |
| `--ci` | Emit CI-native annotations | Disabled |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) | `auto` |
| `--workspace <path>` | Workspace for fingerprint memory | Current dir |
| `--json` | Output structured JSON | Disabled |
| `--provider <provider>` | LLM provider override | Configured |
| `--model <model>` | LLM model override | Configured |
| `--api-key <key>` | API key override | — |
| `--base-url <url>` | Base URL override | — |

---

## Severity Levels

| Level | Description | Exit Code Trigger |
|-------|-------------|-------------------|
| `critical` | System-critical failures | Fails CI |
| `error` | Standard errors | Fails CI |
| `warning` | Warnings (non-blocking) | Passes CI |

**Critical patterns:**
- Segmentation fault
- Core dumped
- Panic
- Fatal
- Out of memory
- Stack overflow
- Data race
- Deadlock

**Error patterns:**
- Exception
- TypeError
- ReferenceError
- Failed
- Traceback

---

## How CI Check Works

```
┌─────────────────────────────────────────────────────────┐
│  Input Processing                                       │
│  1. Read log files or stdin                             │
│  2. Extract error blocks                                │
│  3. Classify by severity                                │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Pattern Matching                                       │
│  1. Build fingerprints for each error                   │
│  2. Check against known fingerprint store               │
│  3. Optionally use AI semantic grouping                 │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Decision Logic                                         │
│  1. Count errors >= severity threshold                  │
│  2. Count recurring known patterns                      │
│  3. Apply --fail-known / --no-fail-known logic          │
│  4. Determine exit code                                 │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Output                                                 │
│  - Console summary                                      │
│  - GitHub annotations (if --ci)                         │
│  - JSON report (if --json)                              │
└─────────────────────────────────────────────────────────┘
```

---

## Examples

### Basic CI Check

```bash
# Fail on errors
errpilot ci-check build.log --severity error

# Fail only on critical
errpilot ci-check build.log --severity critical

# Check multiple files
errpilot ci-check logs/app.log logs/worker.log logs/test.log
```

---

### Known Pattern Detection

```bash
# Fail on recurring known patterns (default)
errpilot ci-check build.log --fail-known

# Only fail on new errors
errpilot ci-check build.log --no-fail-known

# With AI grouping for better pattern matching
errpilot ci-check build.log --ai-group --fail-known
```

---

### GitHub Actions

```bash
# Emit annotations for GitHub Actions
errpilot ci-check build.log --ci

# Full CI mode with JSON
errpilot ci-check build.log --severity error --ci --json > results.json
```

---

### Pipeline Integration

```bash
# Run tests and check
npm test 2>&1 | tee test.log
errpilot ci-check test.log --severity error --ci

# Docker build and check
docker build -t myapp . 2>&1 | tee build.log
errpilot ci-check build.log --severity critical
```

---

## Example Output

### Standard Output

```
  🛡️  ErrPilot CI Check
  ─────────────────────────────────────
  Input: build.log
  Severity threshold: error
  
  Summary:
  ─────────────────────────────────────
  Total errors: 15
  Critical: 3
  Error: 12
  Warning: 8
  
  Recurring patterns: 5
  New patterns: 10
  
  Decision: FAIL
  ─────────────────────────────────────
  ❌ Failing errors: 15 >= threshold
  ❌ Recurring patterns: 5 (fail-known enabled)
  
  Top Errors:
  ─────────────────────────────────────
  ❌ [critical] panic: runtime error: invalid memory address
     Location: main.go:88
     Count: 3
  
  ❌ [error] TypeError: Cannot read property 'x' of undefined
     Location: app.js:42
     Count: 8
  
  ❌ [error] Connection refused to database
     Location: db/connection.go:156
     Count: 4
  
  ErrPilot ci-check: failing=15/15, recurring=5, threshold=error
```

---

### GitHub Actions Annotations

```
::error file=build.log,line=88::panic: runtime error: invalid memory address
::error file=build.log,line=42::TypeError: Cannot read property 'x' of undefined
::warning file=build.log,line=156::Connection refused to database

  🛡️  ErrPilot CI Check
  ─────────────────────────────────────
  CI-native annotations emitted
  Decision: FAIL
```

---

### JSON Output

```json
{
  "input": ["build.log"],
  "severityThreshold": "error",
  "summary": {
    "total": 15,
    "critical": 3,
    "error": 12,
    "warning": 8,
    "failing": 15,
    "recurring": 5,
    "new": 10
  },
  "decision": {
    "pass": false,
    "reason": "failing_errors_exceed_threshold"
  },
  "errors": [
    {
      "severity": "critical",
      "message": "panic: runtime error: invalid memory address",
      "location": {
        "file": "main.go",
        "line": 88
      },
      "fingerprint": "fp_abc123",
      "isRecurring": true,
      "count": 3
    },
    {
      "severity": "error",
      "message": "TypeError: Cannot read property 'x' of undefined",
      "location": {
        "file": "app.js",
        "line": 42
      },
      "fingerprint": "fp_def456",
      "isRecurring": true,
      "count": 8
    }
  ],
  "notice": "ErrPilot ci-check: failing=15/15, recurring=5, threshold=error"
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | CI check passed (no severe errors) |
| `1` | CI check failed (severe errors found) |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `ciCheckDefaultSeverity` | Default severity threshold | `error` |
| `ciCheckFailKnown` | Default fail-known behavior | `true` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_CI_SEVERITY` | Default severity threshold |
| `ERRPILOT_CI_FAIL_KNOWN` | Default fail-known behavior |

---

## Best Practices

### CI Threshold Selection

**For production builds:**
```bash
# Strict - fail on any error
errpilot ci-check build.log --severity error
```

**For development builds:**
```bash
# Lenient - only fail on critical
errpilot ci-check build.log --severity critical
```

**For nightly builds:**
```bash
# Report only - don't fail
errpilot ci-check build.log --severity warning --json > report.json
exit 0
```

---

### Known Pattern Management

**First occurrence (allow):**
```bash
# Let new errors pass first time
errpilot ci-check build.log --no-fail-known
```

**Recurring (block):**
```bash
# Block on known recurring patterns
errpilot ci-check build.log --fail-known
```

---

### AI Grouping

**Enable for better pattern detection:**
```bash
# Semantic grouping for accurate matching
errpilot ci-check build.log --ai-group
```

**Tune thresholds:**
```bash
# Stricter matching
errpilot ci-check build.log --ai-group \
  --semantic-merge-threshold 0.85 \
  --semantic-embedding-threshold 0.9
```

---

## Integration Patterns

### GitHub Actions

```yaml
# .github/workflows/ci-check.yml
name: CI Check

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Tests
        run: npm test 2>&1 | tee test.log
      
      - name: ErrPilot CI Check
        run: |
          errpilot ci-check test.log \
            --severity error \
            --ci \
            --json > results.json
      
      - name: Upload Results
        uses: actions/upload-artifact@v4
        with:
          name: errpilot-results
          path: results.json
```

---

### GitLab CI

```yaml
# .gitlab-ci.yml
errpilot-check:
  stage: test
  script:
    - npm test 2>&1 | tee test.log
    - errpilot ci-check test.log --severity error --json > results.json
  artifacts:
    reports:
      errpilot: results.json
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
```

---

### CircleCI

```yaml
# .circleci/config.yml
version: 2.1
jobs:
  test:
    docker:
      - image: node:18
    steps:
      - checkout
      - run:
          name: Run Tests
          command: npm test 2>&1 | tee test.log
      - run:
          name: ErrPilot CI Check
          command: |
            errpilot ci-check test.log --severity error --json > results.json
      - store_artifacts:
          path: results.json
```

---

### Jenkins Pipeline

```groovy
// Jenkinsfile
pipeline {
  agent any
  
  stages {
    stage('Test') {
      steps {
        sh 'npm test 2>&1 | tee test.log'
      }
    }
    
    stage('ErrPilot Check') {
      steps {
        sh '''
          errpilot ci-check test.log --severity error --json > results.json
        '''
      }
      post {
        always {
          archiveArtifacts artifacts: 'results.json'
        }
      }
    }
  }
}
```

---

## Troubleshooting

### CI Check Fails Unexpectedly

**Problem:** CI fails but errors seem minor.

**Solutions:**
1. Check severity threshold: use `--severity critical`
2. Review error classification in output
3. Use `--no-fail-known` for known issues

---

### Known Patterns Not Detected

**Problem:** Recurring errors not marked as known.

**Solutions:**
1. Check workspace is consistent
2. Enable AI grouping: `--ai-group`
3. Adjust semantic thresholds
4. Verify pilot store exists

---

### GitHub Annotations Not Showing

**Problem:** No annotations in GitHub Actions.

**Solutions:**
1. Ensure `--ci` flag is used
2. Check workflow has correct permissions
3. Verify output format matches GitHub spec

---

## VS Code Extension

### Commands

- **ErrPilot: Pilot CI Check** — Run CI check from workspace

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Pilot CI Check**
3. **Select log files**
4. **View results in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot pilot`](pilot.md) | Runtime monitoring |
| [`errpilot tail`](tail.md) | View recent errors |
| [`errpilot check`](check.md) | Standard CI guardrail |

---

<div align="center">

**Ready for runtime-aware CI?** [Add your first check](#integration-patterns) 🚀

</div>
