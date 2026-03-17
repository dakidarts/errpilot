# ErrPilot CLI Reference

## Global Usage

```bash
errpilot [options] [error...]
```

## Global Options

- `-p, --provider <provider>`
- `-m, --model <model>`
- `--api-key <key>`
- `--base-url <url>`
- `--json`
- `--raw`
- `--no-cache`
- `--cache-ttl <hours>`
- `--no-redact`
- `--redact-emails`
- `--no-color`
- `--compact`
- `--no-highlight`
- `--theme <name>`
- `--ci`
- `--dry-run`

## Commands

### `run <command...>`

Execute a command and analyze any errors.

Options:

- `-p, --provider <provider>`
- `-m, --model <model>`
- `--api-key <key>`
- `--base-url <url>`
- `--json`
- `--raw`
- `--no-cache`
- `--cache-ttl <hours>`
- `--no-redact`
- `--redact-emails`
- `--no-color`
- `--compact`
- `--no-highlight`
- `--theme <name>`
- `--ci`

Example:

```bash
errpilot run npm test
```

### `fix [logFile]`

Generate patched code and a unified diff from an error log.

Options:

- `--log <file>`
- `--stdin`
- `--block <index>`
- `--max-blocks <n>`
- `--max-lines-per-block <n>`
- `--context-lines <n>`
- `--max-files <n>`
- `--max-file-bytes <bytes>`
- `--full-file`
- `--snippet`
- `--include <path...>`
- `--out <file>`
- `--diff-only`
- `--code-only`
- `--apply`
- `--apply-check`
- `--apply-stage`
- `--apply-backup [file]`
- `--apply-rollback`
- `--test <command...>`
- `--json`
- `--raw`
- `--no-cache`
- `--cache-ttl <hours>`
- `--no-redact`
- `--redact-emails`
- `--no-color`
- `--compact`
- `--no-highlight`
- `--theme <name>`
- `--provider <provider>`
- `--model <model>`
- `--api-key <key>`
- `--base-url <url>`
- `--dry-run`

Examples:

```bash
errpilot fix error.log
errpilot fix --stdin < error.log
errpilot fix error.log --apply --test npm test --apply-rollback
```

### `config`

Manage configuration values.

Subcommands:

- `config set <key> <value>`
- `config get <key>`
- `config list`
- `config reset`

### `plugins`

List available language plugins.

### `providers`

List supported providers and required keys.

Options:

- `--provider <id>`
- `--active`
- `--json`
- `--env`
- `--missing`
- `--details`

#### `providers doctor`

Check connectivity and model availability (best effort).

Options:

- `--provider <id>`
- `--active`
- `--model <name>`
- `--timeout <ms>`
- `--probe`
- `--all-models [limit]`
- `--json`

### `cache clear`

Clear response cache.

### `diagnose`

Show environment and provider diagnostics.

### `themes`

Manage color themes.

Subcommands:

- `themes list`
- `themes export <file>`
- `themes import <file>`
- `themes preview`
- `themes template [file]`
- `themes validate <file>`

### `batch <inputs...>`

Analyze multiple error logs and summarize.

Options:

- `-p, --provider <provider>`
- `-m, --model <model>`
- `--api-key <key>`
- `--base-url <url>`
- `--json`
- `--raw`
- `--summary-only`
- `--max-errors <n>`
- `--no-cache`
- `--cache-ttl <hours>`
- `--no-redact`
- `--redact-emails`
- `--no-color`
- `--compact`
- `--no-highlight`
- `--theme <name>`
- `--ci`

Example:

```bash
errpilot batch build.log test.log --summary-only
```
