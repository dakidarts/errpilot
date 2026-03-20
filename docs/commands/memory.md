# `errpilot memory` — Team Knowledge Memory

**Store and retrieve accepted/rejected fixes for team knowledge sharing.**

---

## Synopsis

```bash
errpilot memory stats
errpilot memory search "cannot read property undefined"
errpilot memory suggest --for "TypeError: undefined is not a function"
errpilot memory record --signature "TypeError undefined" --outcome accepted --summary "added null guard"
```

---

## Description

The `memory` command manages team knowledge memory that:

- **Tracks fix outcomes** — Records accepted and rejected fixes
- **Enables similarity search** — Find similar past fixes during analysis
- **Shares team knowledge** — Store institutional debugging knowledge
- **Improves suggestions** — Learn from historical fix patterns

Memory entries are stored in `.errpilot/team-memory.json` and automatically consulted during fix generation to suggest similar past fixes.

Current CLI surfaces: `stats`, `search`, `suggest`, and `record`.

---

## Subcommands

### `errpilot memory stats`

Show memory statistics and acceptance rates.

```bash
errpilot memory stats
errpilot memory stats --json
```

**Example Output:**
```
  📊 Team Memory Statistics
  ─────────────────────────────────────
  Total entries: 342
  Accepted: 287 (83.9%)
  Rejected: 55 (16.1%)
  
  Top providers:
  - openai: 156 entries
  - anthropic: 98 entries
  - ollama: 88 entries
  
  Top languages:
  - javascript: 145 entries
  - python: 98 entries
  - typescript: 67 entries
```

---

### `errpilot memory search`

Search for similar past fixes.

```bash
# Search by error message
errpilot memory search "cannot read property undefined"

# Search with more results
errpilot memory search "TypeError null" --top-k 10

# Search with JSON output
errpilot memory search "async await error" --json
```

**Example Output:**
```
  🔍 Memory Search Results
  ─────────────────────────────────────
  Query: "cannot read property undefined"
  Matches: 5
  
  1. (score: 0.8234) — accepted
     Signature: TypeError undefined property access
     Language: javascript
     Provider: openai · gpt-4.1-mini
     Summary: "added null guard before property access"
     Date: 2025-03-15T14:23:00.000Z
     
     Diff Preview:
     + if (value === null || value === undefined) {
     +   return undefined;
     + }
  
  2. (score: 0.7123) — accepted
     Signature: TypeError cannot read property of undefined
     Language: typescript
     Provider: anthropic · claude-sonnet-4-20250514
     Summary: "used optional chaining operator"
     Date: 2025-03-10T09:45:00.000Z
     
     Diff Preview:
     - return value.property;
     + return value?.property;
```

---

### `errpilot memory suggest`

Suggest similar fixes plus continuous-learning recommendations.

```bash
# Suggest from error text
errpilot memory suggest --for "TypeError: undefined is not a function"

# More candidates
errpilot memory suggest --for "ECONNREFUSED redis" --top-k 8

# Include recommendation payload in JSON
errpilot memory suggest --for "timeout calling payments" --json
```

---

### `errpilot memory record`

Manually record a fix outcome.

```bash
# Record accepted fix
errpilot memory record \
  --signature "TypeError undefined" \
  --outcome accepted \
  --summary "added null guard" \
  --language javascript \
  --provider openai \
  --model gpt-4.1-mini

# Record rejected fix
errpilot memory record \
  --signature "ReferenceError hoisting" \
  --outcome rejected \
  --summary "suggested wrong fix pattern" \
  --language javascript
```

---

### `errpilot memory list`

List memory entries.

```bash
# List recent entries
errpilot memory list --limit 20

# List only accepted
errpilot memory list --outcome accepted

# List by language
errpilot memory list --language javascript

# List with JSON output
errpilot memory list --json
```

---

### `errpilot memory export`

Export memory to a file.

```bash
# Export all entries
errpilot memory export team-memory-export.json

# Export only accepted
errpilot memory export accepted-fixes.json --outcome accepted

# Export with limit
errpilot memory export recent.json --limit 100
```

---

### `errpilot memory import`

Import memory from a file.

```bash
# Import entries
errpilot memory import team-memory-export.json

# Merge with existing (default)
errpilot memory import team-memory-export.json --merge

# Replace existing
errpilot memory import team-memory-export.json --replace
```

---

### `errpilot memory clear`

Clear memory entries.

```bash
# Clear all entries
errpilot memory clear

# Clear with confirmation
errpilot memory clear --yes
```

---

## Options

### Stats Options

| Option | Description | Default |
|--------|-------------|---------|
| `--recommend` | Include continuous-learning recommendations | Disabled |
| `--json` | Output structured JSON | Disabled |

### Search Options

| Option | Description | Default |
|--------|-------------|---------|
| `--top-k <n>` | Number of results to return | `5` |
| `--json` | Output structured JSON | Disabled |

### Suggest Options

| Option | Description | Default |
|--------|-------------|---------|
| `--for <error>` | Error text to match against memory | **Required** |
| `--top-k <n>` | Number of results to return | `5` |
| `--recommend` | Include continuous-learning recommendations | Enabled |
| `--json` | Output structured JSON | Disabled |

### Record Options

| Option | Description | Default |
|--------|-------------|---------|
| `--signature <sig>` | Error signature | **Required** |
| `--outcome <outcome>` | `accepted` or `rejected` | **Required** |
| `--summary <text>` | Fix summary | **Required** |
| `--language <lang>` | Programming language | `unknown` |
| `--provider <provider>` | LLM provider | `unknown` |
| `--model <model>` | LLM model | `unknown` |
| `--diff <diff>` | Diff preview | `""` |
| `--tags <tags...>` | Tags for categorization | — |

### List Options

| Option | Description | Default |
|--------|-------------|---------|
| `--limit <n>` | Maximum entries to show | `20` |
| `--outcome <outcome>` | Filter by outcome | All |
| `--language <lang>` | Filter by language | All |
| `--provider <provider>` | Filter by provider | All |
| `--json` | Output structured JSON | Disabled |

---

## Memory Storage

### File Location

Memory is stored in `.errpilot/team-memory.json`:

```json
{
  "entries": [
    {
      "id": "1710849780-a1b2c3",
      "ts": "2025-03-19T10:30:00.000Z",
      "signature": "TypeError undefined property access",
      "language": "javascript",
      "provider": "openai",
      "model": "gpt-4.1-mini",
      "outcome": "accepted",
      "summary": "added null guard before property access",
      "diffPreview": "--- a/src/utils.js\n+++ b/src/utils.js\n@@ -10,6 +10,9 @@\n function getValue(obj) {\n+  if (obj === null || obj === undefined) {\n+    return undefined;\n+  }\n   return obj.value;\n }",
      "tags": ["null-check", "typescript", "defensive"]
    }
  ]
}
```

### Entry Fields

| Field | Description |
|-------|-------------|
| `id` | Unique entry identifier |
| `ts` | Timestamp of entry |
| `signature` | Error signature/hash |
| `language` | Programming language |
| `provider` | LLM provider used |
| `model` | LLM model used |
| `outcome` | `accepted` or `rejected` |
| `summary` | Human-readable summary |
| `diffPreview` | First 3000 chars of diff |
| `tags` | Categorization tags |

---

## How Memory Works

### Similarity Search

When generating fixes, ErrPilot automatically:

1. **Extracts error signature** — Normalized error representation
2. **Searches memory** — Finds similar past fixes
3. **Scores similarity** — Token-based similarity scoring
4. **Injects context** — Adds similar fixes to prompt

**Similarity Algorithm:**
```
similarity = common_tokens / max(tokens_a, tokens_b)

where:
  common_tokens = tokens present in both signature and query
  tokens_a = unique tokens in signature
  tokens_b = unique tokens in query
```

---

### Automatic Recording

Fixes are automatically recorded when:

1. **Fix is generated** — Via `fix` or `heal` command
2. **User applies patch** — Marked as `accepted`
3. **User rejects patch** — Marked as `rejected`
4. **Validation passes/fails** — Outcome inferred from result

---

## Examples

### Search for Similar Fixes

```bash
# Before fixing a new error, check memory
errpilot memory search "TypeError Cannot read property"

# Output shows similar past fixes with:
# - What fix was applied
# - Whether it was accepted
# - Diff preview
```

---

### Record Manual Fix

```bash
# After manually fixing an error
errpilot memory record \
  --signature "TypeError undefined" \
  --outcome accepted \
  --summary "added optional chaining" \
  --language typescript \
  --diff "return obj?.property;"
```

---

### Export Team Memory

```bash
# Export for sharing with team
errpilot memory export team-knowledge.json

# Commit to repo for team sharing
git add .errpilot/team-memory.json
git commit -m "chore: update team memory"
```

---

### Import Team Memory

```bash
# Import team knowledge from another repo
errpilot memory import ../other-project/.errpilot/team-memory.json

# Merge with existing entries
errpilot memory import team-knowledge.json --merge
```

---

## Example Output

### Stats Output

```
  📊 Team Memory Statistics
  ─────────────────────────────────────
  Total entries: 342
  Accepted: 287 (83.9%)
  Rejected: 55 (16.1%)
  Acceptance Rate: 0.84
  
  By Provider:
  - openai: 156 (45.6%)
  - anthropic: 98 (28.7%)
  - ollama: 88 (25.7%)
  
  By Language:
  - javascript: 145 (42.4%)
  - python: 98 (28.7%)
  - typescript: 67 (19.6%)
  - go: 32 (9.4%)
  
  Recent Activity:
  - Last 7 days: 23 entries
  - Last 30 days: 89 entries
```

---

### Search Output

```
  🔍 Memory Search Results
  ─────────────────────────────────────
  Query: "TypeError undefined"
  Total Matches: 5
  
  1. (score: 0.8234) — ✅ accepted
     Signature: TypeError undefined property access
     Language: javascript
     Provider: openai · gpt-4.1-mini
     Summary: "added null guard before property access"
     Tags: null-check, defensive
     Date: 2025-03-15
     
     Diff Preview:
     + if (value === null || value === undefined) {
     +   return undefined;
     + }
  
  2. (score: 0.7123) — ✅ accepted
     Signature: TypeError cannot read property
     Language: typescript
     Provider: anthropic · claude-sonnet-4-20250514
     Summary: "used optional chaining operator"
     Tags: optional-chaining, modern-js
     Date: 2025-03-10
     
     Diff Preview:
     - return value.property;
     + return value?.property;
  
  3. (score: 0.6543) — ❌ rejected
     Signature: TypeError undefined variable
     Language: javascript
     Provider: ollama · qwen3.5:4b
     Summary: "suggested incorrect null check"
     Tags: false-positive
     Date: 2025-03-08
     
     Note: This fix was rejected - review carefully
```

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `teamMemoryEnabled` | Enable memory integration | `true` |
| `teamMemoryMaxEntries` | Maximum entries to retain | `1200` |
| `teamMemoryAutoRecord` | Auto-record fix outcomes | `true` |
| `teamMemoryPath` | Custom memory file path | `.errpilot/team-memory.json` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_MEMORY_ENABLED` | Enable/disable memory |
| `ERRPILOT_MEMORY_PATH` | Custom memory file path |

---

## Best Practices

### Memory Sharing

**Share memory across team:**
1. **Commit to repo** — `.errpilot/team-memory.json`
2. **Export/Import** — Share between projects
3. **Regular syncs** — Weekly memory updates

**Example workflow:**
```bash
# Weekly team sync
git pull origin main
errpilot memory import .errpilot/team-memory.json --merge
git add .errpilot/team-memory.json
git commit -m "chore: sync team memory"
git push
```

---

### Quality Entries

**Good summaries:**
- Specific about what was changed
- Mention the fix pattern
- Include relevant context

**Examples:**
```
✓ "added null guard before property access"
✓ "used optional chaining (?.) for safe access"
✓ "wrapped in try-catch for async error handling"
✗ "fixed the error" (too vague)
✗ "changed code" (not helpful)
```

---

### Tag Usage

**Useful tags:**
- Fix patterns: `null-check`, `optional-chaining`, `try-catch`
- Error types: `typeerror`, `referenceerror`, `syntaxerror`
- Languages: `typescript`, `python`, `rust`
- Domains: `api`, `database`, `frontend`

---

### Memory Maintenance

**Regular maintenance:**
```bash
# Review old entries
errpilot memory list --limit 50

# Export backup
errpilot memory export backup-$(date +%Y%m%d).json

# Clear very old entries (if needed)
# Edit .errpilot/team-memory.json manually
```

---

## Integration Patterns

### Auto-Record in CI

```yaml
# .github/workflows/memory-record.yml
jobs:
  record:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Tests
        id: test
        run: |
          npm test 2>&1 | tee test-output.log
          echo "exit_code=$?" >> $GITHUB_OUTPUT
      
      - name: Record Fix Outcome
        if: steps.test.outputs.exit_code == 0
        run: |
          # If tests pass after fix, record as accepted
          errpilot memory record \
            --signature "${{ github.event.inputs.error_signature }}" \
            --outcome accepted \
            --summary "CI validation passed" \
            --language javascript
```

---

### Pre-fix Memory Check

```bash
#!/bin/bash
# scripts/check-memory-before-fix.sh

ERROR="$1"

# Search memory first
echo "Checking team memory for similar fixes..."
errpilot memory search "$ERROR" --top-k 3

# If high-score match found, suggest using it
# Otherwise, proceed with normal fix generation
```

---

### Team Knowledge Base

```bash
# Generate knowledge report
errpilot memory list --json | jq '
  group_by(.language) | 
  map({
    language: .[0].language,
    count: length,
    acceptance_rate: (map(select(.outcome == "accepted")) | length) / length
  })
' > team-knowledge-report.json
```

---

## Troubleshooting

### Memory File Not Found

**Problem:** "Memory file not found"

**Solutions:**
1. Check file exists: `ls -la .errpilot/team-memory.json`
2. Create initial memory: `errpilot memory stats`
3. Check path is correct

---

### No Search Results

**Problem:** Search returns no matches.

**Solutions:**
1. Try broader search terms
2. Check memory has entries: `errpilot memory stats`
3. Increase `--top-k` value

---

### Low Similarity Scores

**Problem:** Similar fixes have low scores.

**Solutions:**
1. Use more specific search terms
2. Add more entries to memory
3. Include error signature in search

---

### Memory File Too Large

**Problem:** Memory file grows too large.

**Solutions:**
1. Reduce max entries: Set `teamMemoryMaxEntries`
2. Manually prune old entries
3. Export and archive old entries

---

## VS Code Extension

### Features

- **Automatic search** — Searches memory during fix generation
- **Similar fixes panel** — Shows relevant past fixes
- **One-click apply** — Apply similar fix from memory
- **Outcome recording** — Record accept/reject from UI

### Settings

```json
{
  "errpilot.teamMemoryEnabled": true,
  "errpilot.teamMemoryTopK": 5,
  "errpilot.teamMemoryAutoRecord": true
}
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot fix`](fix.md) | Generate fixes with memory context |
| [`errpilot heal`](heal.md) | Self-healing with memory |
| [`errpilot skills`](skills.md) | Skills discovery |

---

<div align="center">

**Ready to build team knowledge?** [Record your first fix](#record-manual-fix) 🚀

</div>
