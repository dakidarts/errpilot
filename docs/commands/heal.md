# `errpilot heal` — Self-Healing Patch Loops

**Iterative fix generation with validation and automatic rollback.**

> Node CLI only. Python users can run
> `errpilot fix <log> --apply --test "<command>" --apply-rollback` for the same
> apply/validate/rollback loop.

---

## Synopsis

```bash
errpilot heal <logFile> --validate "npm test" --max-attempts 3
```

---

## Description

The `heal` command runs an autonomous self-healing loop that:

1. **Generates a fix** from the error log
2. **Applies the patch** to the workspace
3. **Runs validation** command (tests, build, lint)
4. **Rolls back** if validation fails
5. **Retries** with refined context until success or max attempts

This is ideal for autonomous bug fixing, CI auto-recovery, and iterative debugging.

---

## Usage

### Basic Self-Heal

```bash
# Heal from error log with test validation
errpilot heal test-error.log --validate "npm test"
```

### With Custom Max Attempts

```bash
# Allow up to 5 healing attempts
errpilot heal build.log --validate "npm run build" --max-attempts 5
```

### From Stdin

```bash
# Pipe error output directly
python app.py 2>&1 | errpilot heal --validate "python -m pytest"
```

### With Working Directory

```bash
# Specify working directory for context
errpilot heal error.log --validate "cargo test" --cwd ./rust-project
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--validate <cmd>` | Validation command to run after each patch | **Required** |
| `--max-attempts <n>` | Maximum healing attempts | `3` |
| `--apply-stage` | Auto-stage changes after a successful patch | Disabled |
| `--provider <provider>` | LLM provider to use | Configured |
| `--model <model>` | LLM model name | Configured |
| `--api-key <key>` | Override API key | — |
| `--base-url <url>` | Override API base URL | — |

---

## How It Works

### Healing Loop

```
┌─────────────────────────────────────────────────────────┐
│  Attempt 1/N                                            │
│  1. Generate fix from error log                         │
│  2. Extract unified diff                                │
│  3. Apply patch to workspace                            │
│  4. Run validation command                              │
│     ├─ PASS → Success! Keep changes                     │
│     └─ FAIL → Rollback, refine prompt, retry            │
└─────────────────────────────────────────────────────────┘
         │
         v (if failed)
┌─────────────────────────────────────────────────────────┐
│  Attempt 2/N                                            │
│  Refined prompt includes:                               │
│  - Previous error context                               │
│  - "Previous patch failed validation" feedback          │
│  - Request for narrower/safer patch                     │
└─────────────────────────────────────────────────────────┘
         │
         v (repeat until success or max attempts)
```

### Rollback Mechanism

Before applying each patch:

1. **Snapshot created** — Original file contents saved in memory
2. **Patch applied** — Unified diff applied to workspace
3. **Validation runs** — Test/build/lint command executed
4. **On failure** — Original snapshots restored atomically

---

## Examples

### Fix Test Failures

```bash
# Auto-fix failing tests
errpilot heal test-failure.log --validate "npm test" --max-attempts 3
```

**What happens:**
- Analyzes test failure output
- Generates patch to fix the failing test
- Runs `npm test` to validate
- If tests still fail, rolls back and tries again with refined context

---

### Fix Build Errors

```bash
# Auto-fix compilation errors
errpilot heal build-error.log --validate "cargo build" --max-attempts 5
```

**What happens:**
- Analyzes compiler error messages
- Generates patch to fix type errors, missing imports, etc.
- Runs `cargo build` to validate
- Iterates until build succeeds or max attempts reached

---

### Fix Linting Issues

```bash
# Auto-fix linting violations
errpilot heal lint-errors.log --validate "npm run lint" --max-attempts 3
```

---

### Python Example

```bash
# Fix Python test failures with pytest
errpilot heal pytest-errors.log --validate "python -m pytest tests/" --max-attempts 3
```

---

### Go Example

```bash
# Fix Go build errors
errpilot heal build.log --validate "go build ./..." --max-attempts 3
```

---

### Rust Example

```bash
# Fix Rust compilation errors
errpilot heal cargo-errors.log --validate "cargo check" --max-attempts 5
```

---

## Example Output

```
  🔄 Self-Heal Mode Enabled
  ─────────────────────────
  Input: test-failure.log
  Validation: npm test
  Max attempts: 3

  Attempt 1/3...
  ✓ Fix generated (24 lines changed)
  ✓ Patch applied to 2 files
  ✗ Validation failed (exit code 1)
  → Rolling back changes...

  Attempt 2/3...
  ✓ Fix generated (12 lines changed)
  ✓ Patch applied to 1 file
  ✓ Validation passed!

  🎉 Self-heal succeeded on attempt 2.
  
  Files modified:
  - src/utils.js (12 lines)
  
  Review changes with: git diff
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Self-heal succeeded (validation passed) |
| `1` | Self-heal failed (all attempts exhausted or error) |

---

## Configuration

### VS Code Extension Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `errpilot.selfHealMaxAttempts` | Maximum healing attempts | `3` |
| `errpilot.selfHealValidateCommand` | Default validation command | `""` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_HEAL_MAX_ATTEMPTS` | Override max attempts |
| `ERRPILOT_HEAL_VALIDATE_CMD` | Default validation command |

---

## Best Practices

### Validation Commands

**Good validation commands:**
- Return exit code `0` on success
- Return non-zero on failure
- Are fast to execute
- Have deterministic output

**Examples:**
```bash
# Test suites
npm test
pytest tests/
cargo test
go test ./...

# Build checks
npm run build
cargo check
go build ./...
tsc --noEmit

# Linting
npm run lint
eslint src/
ruff check .
```

### Max Attempts

- **Start with 3** — Good balance for most cases
- **Increase to 5** — For complex bugs needing iteration
- **Decrease to 1-2** — For quick, simple fixes

### Error Logs

**Best inputs:**
- Full test output with stack traces
- Compiler error messages with file/line info
- Build logs with specific failure points

**Avoid:**
- Truncated logs missing context
- Multiple unrelated errors (use `fix` instead)

---

## Comparison: heal vs fix

| Feature | `heal` | `fix` |
|---------|--------|-------|
| Validation | Automatic with rollback | Manual |
| Iteration | Multiple attempts | Single attempt |
| Rollback | Automatic on failure | Manual |
| Best for | Autonomous fixing | Manual review |
| Speed | Slower (multiple rounds) | Faster (single pass) |

---

## Troubleshooting

### No Diff Generated

**Problem:** Self-heal produces no patch.

**Solutions:**
1. Check error log has clear failure context
2. Use `--debug` to see LLM response
3. Try `fix` command for manual review first

---

### Validation Always Fails

**Problem:** All attempts fail validation.

**Solutions:**
1. **Check validation command** — Ensure it works manually
2. **Increase max attempts** — `--max-attempts 5`
3. **Use better provider** — Try stronger model
4. **Simplify the error** — Focus on single failure

---

### Rollback Not Working

**Problem:** Changes not reverted on failure.

**Solutions:**
1. Check file permissions
2. Ensure files aren't locked by other processes
3. Use git to manually restore: `git checkout .`

---

### Patches Don't Apply

**Problem:** Generated patches fail to apply.

**Solutions:**
1. Include more context in error log
2. Use `--context` to add relevant files
3. Try `fix` command with `--tui` for manual selection

---

## Integration Patterns

### CI Auto-Recovery

```yaml
# .github/workflows/auto-fix.yml
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run tests
        id: test
        run: npm test || echo "FAILED"
      
      - name: Auto-fix failures
        if: steps.test.outputs == 'FAILED'
        run: |
          npm test 2>&1 | tee test-error.log
          errpilot heal test-error.log --validate "npm test" --max-attempts 3
```

### Pre-commit Hook

```bash
#!/bin/bash
# .git/hooks/pre-commit

# Run tests
npm test 2>&1 | tee /tmp/test-error.log

if [ $? -ne 0 ]; then
  echo "Tests failed, attempting auto-fix..."
  errpilot heal /tmp/test-error.log --validate "npm test" --max-attempts 2
fi
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot fix`](fix.md) | Generate patches without auto-validation |
| [`errpilot run`](run.md) | Run command and analyze errors |
| [`errpilot eval`](eval.md) | Evaluate fix quality on corpus |

---

## Next Steps

- [Fix Command](fix.md) — Manual patch generation
- [Eval Command](eval.md) — Benchmark fix quality
- [VS Code Features](../../extensions/vscode/docs/features.md) — In-editor self-heal

---

<div align="center">

**Ready to auto-fix?** Try [`errpilot heal`](#usage) with your test suite 🚀

</div>
