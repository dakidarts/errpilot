# `errpilot fix` — Generate Fixes from Error Logs

**Generate patched code and unified diffs from error logs.**

---

## Synopsis

```bash
errpilot fix [logFile] [options]
errpilot fix pwd [options]
```

---

## Description

The `fix` command analyzes error logs and generates:

- **Patched code** — Corrected code sections
- **Unified diff** — Git-compatible diff for applying changes
- **Fix explanations** — What was changed and why

It can optionally apply the diff directly to your working tree.

`fix pwd` analyzes a set of files/directories and generates a patch without a log file.

---

## Usage

### Basic Fix from Log File

```bash
errpilot fix error.log
```

### Read from Stdin

```bash
cat error.log | errpilot fix --stdin
```

### Apply Fix Directly

```bash
errpilot fix error.log --apply
```

### Apply and Run Tests

```bash
errpilot fix error.log --apply --test npm test
```

### Apply with Rollback on Test Failure

```bash
errpilot fix error.log --apply --test npm test --apply-rollback
```

### Project Mode (No Log)

```bash
errpilot fix pwd --file src/index.js --goal "Fix runtime crash"
errpilot fix pwd --dir src --discover --security
errpilot fix project --goal "Review and patch the project"
```

---

## Options

### Input Options

| Option | Description |
|--------|-------------|
| `--log <file>` | Error log file (alternative to positional) |
| `--stdin` | Read error log from stdin |
| `--block <index>` | Which error block to use (0-based) |
| `--max-blocks <n>` | Max error blocks to detect |
| `--max-lines-per-block <n>` | Max lines per error block |

### Project Mode Options (`fix pwd`)

| Option | Description |
|--------|-------------|
| `--file <path...>` | Files to include |
| `--dir <path...>` | Directories to include |
| `--discover, -d` | Auto-discover files under project root |
| `--exclude <path...>` | Exclude directories/files by name |
| `--goal <text>` | Describe goal/problem |
| `--security` | Focus on defensive security hardening |

### Context Options

| Option | Description |
|--------|-------------|
| `--context-lines <n>` | Context lines around error line |
| `--max-files <n>` | Max files to include for patching |
| `--max-file-bytes <bytes>` | Max file size for full context |
| `--full-file` | Always include full file content |
| `--snippet` | Always include snippets only |
| `--include <path...>` | Extra files to include as context |

### Output Options

| Option | Description |
|--------|-------------|
| `--out <file>` | Write output to a file |
| `--diff-only` | Only output the diff section |
| `--code-only` | Only output patched code section |
| `--json` | Output structured JSON |
| `--raw` | Output raw LLM response |
| `--debug` | Print safe request metadata |

### Reliability Options

| Option | Description |
|--------|-------------|
| `--no-cache` | Disable response cache |
| `--cache-ttl <hours>` | Response cache TTL in hours |
| `--debug` | Print safe request metadata |
| `--dry-run` | Validate the fix pipeline without calling the provider |

### Self-Heal Options

| Option | Description |
|--------|-------------|
| `--self-heal` | Run the fix loop: propose patch, apply, validate, rollback, retry |
| `--auto-iterate` | Same as `--self-heal` (kept as an alias) |
| `--validate <command>` | Validation command to gate each fix iteration |
| `--max-attempts <n>` | Max fix iterations before giving up |
| `--stream-commentary` | Stream heal loop commentary |
| `--incident-id <id>` | Reference an ingested runtime incident instead of a log file |
| `--policy` | Run policy checks (licenses, secrets, line length) |
| `--policy-max-line <n>` | Policy max line length |

### Apply Options

| Option | Description |
|--------|-------------|
| `--apply` | Apply the diff to working tree |
| `--apply-check` | Validate diff applies cleanly |
| `--apply-stage` | Auto-stage changes after applying |
| `--apply-backup [file]` | Save diff before applying |
| `--apply-rollback` | Revert if tests fail |
| `--test <command...>` | Run tests after patching |
| `--tui` | Interactive Fix Review (select hunks and apply) |

### Live Fix Options

| Option | Description |
|--------|-------------|
| `--watch` | Live Fix: re-run when log changes |
| `--watch-interval <seconds>` | Poll interval for watch mode |
| `--auto-apply-safe` | Auto-apply tiny diffs in watch mode |
| `--auto-apply-max-lines <n>` | Max changed lines for safe auto-apply |

### Provider Options

| Option | Description |
|--------|-------------|
| `--provider <provider>` | LLM provider |
| `--model <model>` | LLM model name |
| `--api-key <key>` | Override API key |
| `--base-url <url>` | Override API base URL |

### Other Options

| Option | Description |
|--------|-------------|
| `--no-cache` | Disable response cache |
| `--cache-ttl <hours>` | Cache TTL in hours |
| `--no-color` | Disable color output |
| `--theme <name>` | Color theme |
| `--dry-run` | No-op (for CI smoke checks) |

---

## Examples

### Generate Fix from Log

```bash
errpilot fix build.log
```

### Read Error from Stdin

```bash
npm run build 2>&1 | errpilot fix --stdin
```

### Select Specific Error Block

```bash
# When log has multiple errors, pick block 0 (first)
errpilot fix error.log --block 0
```

### Apply Fix to Working Tree

```bash
errpilot fix error.log --apply
```

### Apply and Stage Changes

```bash
errpilot fix error.log --apply --apply-stage
```

### Apply with Backup

```bash
# Save backup patch before applying
errpilot fix error.log --apply --apply-backup

# Or specify backup filename
errpilot fix error.log --apply --apply-backup my-fix.patch
```

### Apply and Test

```bash
# Apply and run tests
errpilot fix error.log --apply --test npm test

# Rollback if tests fail
errpilot fix error.log --apply --test npm test --apply-rollback
```

### Output Only Diff

```bash
errpilot fix error.log --diff-only
```

### Output Only Patched Code

```bash
errpilot fix error.log --code-only
```

### Write to File

```bash
errpilot fix error.log --out fix-output.txt
```

### Include Extra Context Files

```bash
errpilot fix error.log --include src/utils.js src/config.js
```

### Fix PWD Example

```bash
errpilot fix pwd --dir src --discover --goal "Fix failing login flow" --apply
```

### Limit Files for Large Logs

```bash
errpilot fix error.log --max-files 4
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

  🧩 Provider: ollama · qwen3.5:4b
  🧾 Tokens: req 642 • res 188 • total 830
  ⚡ Speed: 28.4 tok/s

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

---

## Workflow Examples

### Quick Fix Workflow

```bash
# 1. Generate and review fix
errpilot fix error.log

# 2. If good, apply it
errpilot fix error.log --apply

# 3. Run tests
npm test
```

### Safe Fix Workflow with Rollback

```bash
# Apply, test, and rollback on failure
errpilot fix error.log --apply --test npm test --apply-rollback
```

### CI Fix Workflow

```bash
# Generate fix in CI, output diff only
errpilot fix error.log --diff-only --json
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Fix generated (and tests passed if --test used) |
| `1` | Fix failed or tests failed with --apply-rollback |

---

## Tips

### Multiple Error Blocks

If your log has multiple error blocks, use `--block` to select:

```bash
errpilot fix error.log --block 0  # First error
errpilot fix error.log --block 1  # Second error
```

### Large Logs

For large logs, limit the scope:

```bash
errpilot fix error.log --max-blocks 2 --max-files 4
```

### Review Before Applying

Always review the generated fix before applying:

```bash
# First, see the fix
errpilot fix error.log

# Then apply if it looks good
errpilot fix error.log --apply
```

### Live Fix Mode (Watch + Auto Refresh)

Live Fix re-runs `fix` when the log changes and refreshes the diff:

```bash
# Watch a log and re-run on change
errpilot fix error.log --watch

# Watch with a custom polling interval (seconds)
errpilot fix error.log --watch --watch-interval 2
```

For tiny diffs, you can optionally auto-apply:

```bash
errpilot fix error.log --watch --auto-apply-safe
errpilot fix error.log --watch --auto-apply-safe --auto-apply-max-lines 8
```

### Fix Safety Explanation

ErrPilot adds a short safety note block so you can quickly validate the patch rationale before applying.

---

### Backup Strategy

Use backup for safety:

```bash
errpilot fix error.log --apply --apply-backup
```

---

## How It Works

1. **Parse Log** — Extracts error blocks from the log
2. **Gather Context** — Reads relevant source files
3. **LLM Analysis** — Generates fix and diff
4. **Apply (optional)** — Applies diff with git

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot`](analyze.md) | Analyze an error message |
| [`errpilot run`](run.md) | Run command and analyze errors |
| [`errpilot batch`](batch.md) | Analyze multiple logs |

---

## Troubleshooting

### No Diff Generated

- Ensure the error log contains actionable errors
- Try with a different model for better fix suggestions

### Diff Won't Apply

- Check that source files haven't changed
- Use `--apply-check` to validate first:
  ```bash
  errpilot fix error.log --apply-check
  ```

### Wrong Fix

- Include more context files: `--include src/utils.js`
- Use `--full-file` for complete file context

---

## Next Steps

- [Fix Mode Guide](../guides/fix-mode.md) — Complete fix workflow guide
- [Analyze Command](analyze.md) — Basic error analysis
- [Run Command](run.md) — Execute and analyze

---

<div align="center">

**Want to automate fixes?** Read the [Fix Mode Guide](../guides/fix-mode.md) 🚀

</div>
