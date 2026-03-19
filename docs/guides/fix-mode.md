# Fix Mode Workflow Guide

**Complete guide to using ErrPilot's fix mode for automatic patches.**

---

## Table of Contents

- [Overview](#overview)
- [Basic Usage](#basic-usage)
- [Fix Workflow](#fix-workflow)
- [Advanced Options](#advanced-options)
- [Live Fix Mode](#live-fix-mode)
- [Safety Notes](#safety-notes)
- [Best Practices](#best-practices)
- [Examples](#examples)
- [Troubleshooting](#troubleshooting)

---

## Overview

Fix mode generates:

- **Patched code** — Corrected code sections
- **Unified diff** — Git-compatible patches
- **Fix explanations** — What changed and why

It can optionally apply fixes directly to your working tree.

---

## Basic Usage

### From Error Log

```bash
errpilot fix error.log
```

### From Stdin

```bash
cat error.log | errpilot fix --stdin
```

### Apply Fix

```bash
errpilot fix error.log --apply
```

### Apply and Test

```bash
errpilot fix error.log --apply --test npm test
```

### Live Fix (Watch Mode)

```bash
# Re-run fix whenever the log changes
errpilot fix error.log --watch

# Custom polling interval in seconds
errpilot fix error.log --watch --watch-interval 2

# Safe auto-apply for tiny diffs
errpilot fix error.log --watch --auto-apply-safe --auto-apply-max-lines 8
```

### Project Mode (No Log)

```bash
errpilot fix pwd --file src/index.js --goal "Fix runtime crash"
errpilot fix pwd --dir src --discover --security
```

---

## Fix Workflow

### Step 1: Capture the Error

```bash
# Run build and capture error
npm run build 2>&1 | tee build.log

# Or run tests
npm test 2>&1 | tee test.log
```

### Step 2: Generate Fix

```bash
# Generate fix from log
errpilot fix build.log
```

### Step 3: Review Fix

Review the generated patch and explanations.

### Step 4: Apply Fix

```bash
# Apply the diff
errpilot fix build.log --apply

# Or apply and stage
errpilot fix build.log --apply --apply-stage
```

### Step 5: Test Fix

```bash
# Apply and run tests
errpilot fix build.log --apply --test npm test

# With rollback on failure
errpilot fix build.log --apply --test npm test --apply-rollback
```

---

## Advanced Options

### Select Error Block

For logs with multiple errors:

```bash
# First error block
errpilot fix error.log --block 0

# Second error block
errpilot fix error.log --block 1
```

### Limit Scope

```bash
# Max error blocks
errpilot fix error.log --max-blocks 2

# Max files to patch
errpilot fix error.log --max-files 4

# Context lines
errpilot fix error.log --context-lines 80
```

### Include Extra Context

```bash
# Add files for context
errpilot fix error.log --include src/utils.js src/config.js
```

### Output Options

```bash
# Only diff
errpilot fix error.log --diff-only

# Only patched code
errpilot fix error.log --code-only

# Write to file
errpilot fix error.log --out fix-output.txt

# JSON output
errpilot fix error.log --json
```

### Apply Options

```bash
# Check if diff applies cleanly
errpilot fix error.log --apply-check

# Apply with backup
errpilot fix error.log --apply --apply-backup

# Apply with specific backup file
errpilot fix error.log --apply --apply-backup my-fix.patch

# Apply and stage
errpilot fix error.log --apply --apply-stage

# Rollback on test failure
errpilot fix error.log --apply --test npm test --apply-rollback
```

### Interactive Fix Review (TUI)

```bash
errpilot fix error.log --tui
```

---

## Live Fix Mode

Live Fix keeps a log file under watch and refreshes the diff on change. Pair it with safe auto-apply to ship tiny, low-risk changes immediately.

---

## Safety Notes

Fix output includes a short **“Why this fix is safe”** section to help you validate the patch quickly before applying.

---

## Best Practices

### Always Review Before Applying

```bash
# First, see the fix
errpilot fix error.log

# Then apply if it looks good
errpilot fix error.log --apply
```

### Use Backup for Safety

```bash
errpilot fix error.log --apply --apply-backup
```

### Test After Applying

```bash
errpilot fix error.log --apply --test npm test
```

### Use Rollback in CI

```bash
errpilot fix error.log --apply --test npm test --apply-rollback
```

### Include Relevant Context

```bash
errpilot fix error.log --include src/utils.js
```

---

## Examples

### TypeScript Error

```bash
# Capture error
npx tsc 2>&1 | tee ts-error.log

# Generate fix
errpilot fix ts-error.log

# Apply and test
errpilot fix ts-error.log --apply --test npm test
```

### Python Error

```bash
# Capture error
python app.py 2>&1 | tee py-error.log

# Generate and apply fix
errpilot fix py-error.log --apply

# Test
python -m pytest
```

### Rust Error

```bash
# Capture error
cargo build 2>&1 | tee rust-error.log

# Generate fix
errpilot fix rust-error.log

# Apply and rebuild
errpilot fix rust-error.log --apply --test cargo build
```

### Multiple Errors

```bash
# Log with multiple errors
npm run build 2>&1 | tee build.log

# Fix first error
errpilot fix build.log --block 0 --apply

# Fix second error
errpilot fix build.log --block 1 --apply
```

### CI Auto-Fix

```yaml
# .github/workflows/autofix.yml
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
        run: errpilot config set provider openai
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}

      - name: Build and capture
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

### Dry Run for Review

```bash
# Generate fix without applying
errpilot fix error.log --out fix.txt

# Review
cat fix.txt

# Apply if good
errpilot fix error.log --apply
```

---

## Example Output

```
──────────────────────────────────────────────────────────
  🧾 Fix Analysis
──────────────────────────────────────────────────────────

📁 Patched Files:
  src/app.py

🔧 Changes:
  - Convert int to str before concatenation
  - Use f-string for cleaner formatting

🧾 Diff:
--- a/src/app.py
+++ b/src/app.py
@@ -40,7 +40,7 @@
 def greet(age):
-    return "Age: " + age + " years old"
+    return f"Age: {age} years old"

⚠️ Notes:
  - Verify the change matches your intent
  - Run tests to confirm fix works

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

---

## Troubleshooting

### No Diff Generated

- Ensure error log contains actionable errors
- Try with a different model:
  ```bash
  errpilot fix error.log --provider openai --model gpt-4.1-mini
  ```

### Diff Won't Apply

Check files haven't changed:

```bash
# Check current state
git status

# Validate diff
errpilot fix error.log --apply-check
```

### Wrong Fix

Include more context:

```bash
errpilot fix error.log --include src/utils.js --full-file
```

### Multiple Errors

Select specific block:

```bash
errpilot fix error.log --block 0
```

### Large Logs

Limit scope:

```bash
errpilot fix error.log --max-blocks 2 --max-files 4
```

---

## Tips

### Quick Fix Cycle

```bash
# Generate, review, apply
errpilot fix error.log
errpilot fix error.log --apply
```

### Safe Apply

```bash
# Check first
errpilot fix error.log --apply-check

# Then apply
errpilot fix error.log --apply
```

### Backup Strategy

```bash
# Save backup
errpilot fix error.log --apply --apply-backup fix.patch

# If needed, revert
git apply -R fix.patch
```

### Test Integration

```bash
# Apply and test with rollback
errpilot fix error.log --apply --test npm test --apply-rollback
```

---

## Related Documentation

- [Fix Command](../commands/fix.md) — Complete fix command reference
- [CI Integration](ci-integration.md) — Use fix mode in CI
- [Analyze Command](../commands/analyze.md) — Basic error analysis

---

<div align="center">

**Ready to fix?** Try [`errpilot fix`](../commands/fix.md) now 🚀

</div>
