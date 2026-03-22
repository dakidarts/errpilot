# `errpilot patch` — Incident Patch Workflows

**Preview proposed patches for incidents with risk analysis and rollback planning.**

---

## Synopsis

```bash
errpilot patch preview <incident-id> [options]
errpilot patch apply <incident-id> [options]
errpilot patch validate <incident-id> [options]
```

---

## Description

The `patch` command manages incident fix patches:

- **Patch preview** — View proposed fixes before applying
- **Risk analysis** — Identify risky changes and hotspots
- **Rollback planning** — Generate rollback strategies
- **Validation** — Test patches before full application
- **Provider integration** — AI-powered patch generation

Use `patch` to:
- Review proposed fixes for runtime incidents
- Assess patch risk before applying
- Plan rollback strategies
- Validate patches in CI/CD

For standalone diff analysis without incident IDs, use [`errpilot diff-intel`](diff-intel.md).

---

## Subcommands

### `errpilot patch preview`

Preview a proposed patch for an incident.

```bash
# Basic preview
errpilot patch preview 1761234567890-ab12cd

# With risk analysis
errpilot patch preview 1761234567890-ab12cd --risk

# With rollback plan
errpilot patch preview 1761234567890-ab12cd --rollback-plan

# Full analysis
errpilot patch preview 1761234567890-ab12cd --risk --rollback-plan

# Preview + temporary validation (auto rollback)
errpilot patch preview 1761234567890-ab12cd --risk --verify "npm test" --verify-timeout 300
```

---

### `errpilot patch apply`

Apply a patch to the workspace.

```bash
# Apply patch
errpilot patch apply 1761234567890-ab12cd

# Apply with validation
errpilot patch apply 1761234567890-ab12cd --validate "npm test"

# Apply with rollback on failure
errpilot patch apply 1761234567890-ab12cd \
  --validate "npm test" \
  --rollback-on-fail
```

---

### `errpilot patch validate`

Validate a patch without applying.

```bash
# Validate patch applies cleanly
errpilot patch validate 1761234567890-ab12cd

# Validate with test command
errpilot patch validate 1761234567890-ab12cd --test "npm test"
```

---

## Options

### Preview Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--risk` | Include diff risk hotspot summary | Disabled |
| `--rollback-plan` | Include rollback plan | Disabled |
| `--verify <command>` | Temporarily apply preview diff, run validation command, then rollback | Disabled |
| `--verify-timeout <sec>` | Verification timeout in seconds | `300` |
| `--provider <provider>` | Provider override | Configured |
| `--model <model>` | Model override | Configured |
| `--api-key <key>` | API key override | — |
| `--base-url <url>` | Base URL override | — |
| `--json` | Output structured JSON | Disabled |

### Apply Options

| Option | Description | Default |
|--------|-------------|---------|
| `--validate <cmd>` | Validation command | — |
| `--rollback-on-fail` | Rollback if validation fails | Disabled |
| `--dry-run` | Preview without applying | Disabled |
| `--workspace <path>` | Workspace root | Current dir |

### Validate Options

| Option | Description | Default |
|--------|-------------|---------|
| `--test <cmd>` | Test command | — |
| `--workspace <path>` | Workspace root | Current dir |
| `--json` | Output structured JSON | Disabled |

---

## Risk Analysis

### Risk Levels

| Level | Description | Action |
|-------|-------------|--------|
| **Low** | Small, isolated changes | Safe to apply |
| **Medium** | Multiple files or moderate changes | Review recommended |
| **High** | Core files or large changes | Careful review required |

### Risk Factors

| Factor | Increases Risk |
|--------|---------------|
| Files changed > 5 | ✓ |
| Lines changed > 100 | ✓ |
| Core files (auth, db, config) | ✓ |
| Multiple hunks per file | ✓ |
| Changes to test files | ✓ (lower) |

---

## Rollback Planning

### Rollback Strategies

| Strategy | Description | When to Use |
|----------|-------------|-------------|
| **Git revert** | `git revert <commit>` | Clean git history |
| **Git checkout** | `git checkout HEAD~1 <files>` | Quick rollback |
| **Patch reverse** | `patch -R < patch.diff` | Non-git workspaces |
| **Backup restore** | Restore from backup | Critical changes |

### Rollback Plan Output

```
Rollback Plan:
─────────────────────────────────────
1. Quick rollback:
   git checkout HEAD~1 src/app.js src/api/handler.js

2. Full revert:
   git revert HEAD

3. Manual patch reverse:
   patch -R < /tmp/patch-1761234567890-ab12cd.diff

Files to restore:
- src/app.js (12 lines changed)
- src/api/handler.js (8 lines changed)

Validation after rollback:
npm test
```

---

## Examples

### Preview Patch

```bash
# Basic preview
errpilot patch preview 1761234567890-ab12cd

# Output:
# 🧩 Patch Preview
# ─────────────────────────────────────
# Incident: 1761234567890-ab12cd
# Files: 2
# Lines: +15 -3
# 
# --- a/src/app.js
# +++ b/src/app.js
# @@ -39,7 +39,10 @@
#  function handleNullCheck(value) {
# +  if (value === null || value === undefined) {
# +    return undefined;
# +  }
#    return value.x;
#  }
```

---

### Preview with Risk Analysis

```bash
# Full risk analysis
errpilot patch preview 1761234567890-ab12cd --risk

# Output includes:
# 📊 Risk Analysis
# ─────────────────────────────────────
# Risk Level: LOW
# 
# Factors:
# ✓ Small change (15 lines)
# ✓ Single function modification
# ✓ No core file changes
# 
# Hotspots:
# - src/app.js: handleNullCheck (null handling)
# 
# Recommendation: Safe to apply
```

---

### Preview with Verification

```bash
# Validate preview in-place then auto-rollback
errpilot patch preview 1761234567890-ab12cd --risk --verify "npm test" --verify-timeout 300

# Output includes:
# 🧪 Verification
# Command: npm test
# Status: passed
# Exit Code: 0
```

---

### Preview with Rollback Plan

```bash
# With rollback planning
errpilot patch preview 1761234567890-ab12cd --rollback-plan

# Output includes:
# 🔄 Rollback Plan
# ─────────────────────────────────────
# Quick rollback:
#   git checkout HEAD~1 src/app.js
# 
# Full revert:
#   git revert HEAD
# 
# Files affected:
# - src/app.js (12 lines)
```

---

### Apply Patch

```bash
# Apply with validation
errpilot patch apply 1761234567890-ab12cd --validate "npm test"

# Apply with automatic rollback on failure
errpilot patch apply 1761234567890-ab12cd \
  --validate "npm test" \
  --rollback-on-fail
```

---

## Example Output

### Preview Output

```
  🧩 Patch Preview
  ─────────────────────────────────────
  Incident: 1761234567890-ab12cd
  Generated: 2025-03-19T15:00:00.000Z
  
  Summary:
  - Files: 2
  - Hunks: 3
  - Lines: +15 -3
  
  Diff:
  ─────────────────────────────────────
  --- a/src/app.js
  +++ b/src/app.js
  @@ -39,7 +39,10 @@
   function handleNullCheck(value) {
  +  if (value === null || value === undefined) {
  +    return undefined;
  +  }
     return value.x;
   }
   
  --- a/src/api/handler.js
  +++ b/src/api/handler.js
  @@ -86,6 +86,8 @@
   async function processRequest(req, res) {
     const data = await fetchData();
  +  if (!data) {
  +    return res.status(400).json({ error: 'No data' });
  +  }
     res.json({ result: data.value });
   }
  
  📁 Patched Files:
  - src/app.js (12 lines added)
  - src/api/handler.js (3 lines added)
```

---

### Risk Analysis Output

```
  📊 Risk Analysis
  ─────────────────────────────────────
  
  Risk Level: LOW ✓
  
  Score: 25/100 (lower is safer)
  
  Factors:
  ─────────────────────────────────────
  ✓ Small change: 15 lines added
  ✓ Few files: 2 files modified
  ✓ Single function scope
  ✓ No core file changes
  ✓ No authentication changes
  ✓ No database schema changes
  
  Hotspots:
  ─────────────────────────────────────
  - src/app.js: handleNullCheck
    Type: Null handling
    Impact: Low (defensive coding)
  
  - src/api/handler.js: processRequest
    Type: Input validation
    Impact: Low (error handling)
  
  Recommendation:
  ─────────────────────────────────────
  Safe to apply. Low-risk defensive changes.
```

---

### Rollback Plan Output

```
  🔄 Rollback Plan
  ─────────────────────────────────────
  
  Quick Rollback:
  ─────────────────────────────────────
  git checkout HEAD~1 src/app.js src/api/handler.js
  
  Full Revert:
  ─────────────────────────────────────
  git revert HEAD
  
  Manual Reverse:
  ─────────────────────────────────────
  patch -R < /tmp/patch-1761234567890-ab12cd.diff
  
  Files to Restore:
  ─────────────────────────────────────
  - src/app.js (12 lines changed)
    Backup: .errpilot/backups/app.js.1710849780
  - src/api/handler.js (3 lines changed)
    Backup: .errpilot/backups/handler.js.1710849780
  
  Validation After Rollback:
  ─────────────────────────────────────
  npm test
  
  Notes:
  - Backups stored in .errpilot/backups/
  - Original commit will remain in history
  - Consider git revert for clean history
```

---

### JSON Output

```json
{
  "incidentId": "1761234567890-ab12cd",
  "patch": {
    "files": 2,
    "hunks": 3,
    "additions": 15,
    "deletions": 3,
    "diff": "--- a/src/app.js\n+++ b/src/app.js\n..."
  },
  "risk": {
    "level": "low",
    "score": 25,
    "factors": {
      "linesChanged": 15,
      "filesChanged": 2,
      "coreFilesChanged": 0,
      "authChanges": false,
      "dbChanges": false
    },
    "hotspots": [
      {
        "file": "src/app.js",
        "function": "handleNullCheck",
        "type": "Null handling",
        "impact": "low"
      }
    ]
  },
  "rollbackPlan": {
    "quickRollback": "git checkout HEAD~1 src/app.js src/api/handler.js",
    "fullRevert": "git revert HEAD",
    "manualReverse": "patch -R < /tmp/patch-1761234567890-ab12cd.diff",
    "backups": [
      {
        "file": "src/app.js",
        "backup": ".errpilot/backups/app.js.1710849780"
      }
    ]
  }
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Patch previewed/applied/validated successfully |
| `1` | Patch operation failed |
| `2` | Validation failed (with rollback if enabled) |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `patchDefaultValidate` | Default validation command | `""` |
| `patchRollbackOnFail` | Default rollback behavior | `false` |
| `patchBackupDir` | Backup directory | `.errpilot/backups/` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_PATCH_VALIDATE` | Default validation command |
| `ERRPILOT_PATCH_BACKUP_DIR` | Custom backup directory |

---

## Best Practices

### Before Applying

1. **Preview first:**
   ```bash
   errpilot patch preview <id> --risk --rollback-plan
   ```

2. **Review risk analysis:**
   - Check risk level
   - Review hotspots
   - Understand changes

3. **Plan validation:**
   ```bash
   # Define test command
   errpilot patch apply <id> --validate "npm test"
   ```

---

### During Application

1. **Use dry-run for first review:**
   ```bash
   errpilot patch apply <id> --dry-run
   ```

2. **Enable rollback for risky changes:**
   ```bash
   errpilot patch apply <id> \
     --validate "npm test" \
     --rollback-on-fail
   ```

---

### After Application

1. **Run full test suite:**
   ```bash
   npm test
   ```

2. **Verify in application:**
   - Check logs
   - Monitor metrics
   - Test affected features

3. **Commit changes:**
   ```bash
   git add -A
   git commit -m "fix: Apply patch for incident <id>"
   ```

---

## Integration Patterns

### CI Patch Validation

```yaml
# .github/workflows/patch-validate.yml
name: Patch Validation

on:
  workflow_dispatch:
    inputs:
      incident_id:
        description: 'Incident ID'
        required: true

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Preview Patch
        run: |
          errpilot patch preview ${{ github.event.inputs.incident_id }} \
            --risk \
            --json > patch-preview.json
      
      - name: Apply Patch
        run: |
          errpilot patch apply ${{ github.event.inputs.incident_id }} \
            --validate "npm test" \
            --rollback-on-fail
      
      - name: Upload Preview
        uses: actions/upload-artifact@v4
        with:
          name: patch-preview
          path: patch-preview.json
```

---

### Automated Fix Workflow

```bash
#!/bin/bash
# scripts/auto-fix.sh

INCIDENT_ID=$1

if [ -z "$INCIDENT_ID" ]; then
  echo "Usage: auto-fix.sh <incident-id>"
  exit 1
fi

# Preview patch
echo "Previewing patch..."
errpilot patch preview "$INCIDENT_ID" --risk

# Ask for confirmation
read -p "Apply patch? (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  exit 1
fi

# Apply with validation
echo "Applying patch..."
errpilot patch apply "$INCIDENT_ID" \
  --validate "npm test" \
  --rollback-on-fail

if [ $? -eq 0 ]; then
  echo "✓ Patch applied successfully"
else
  echo "✗ Patch application failed"
  exit 1
fi
```

---

## Troubleshooting

### Patch Not Found

**Problem:** "Incident ID not found"

**Solutions:**
1. Check incident ID format
2. Verify incident exists: `errpilot tail --json`
3. Ensure pilot store is populated

---

### Patch Fails to Apply

**Problem:** "Patch does not apply cleanly"

**Solutions:**
1. Check file state matches patch base
2. Run `git status` to see local changes
3. Stash or commit local changes first
4. Manually resolve conflicts

---

### Validation Fails

**Problem:** Tests fail after patch application

**Solutions:**
1. Review test output for specific failures
2. Check if rollback occurred (if enabled)
3. Manually rollback: `git checkout HEAD~1`
4. Regenerate patch with more context

---

## VS Code Extension

### Commands

- **ErrPilot: Patch Preview** — Preview incident patch
- **ErrPilot: Apply Patch** — Apply patch to workspace

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Patch Preview**
3. **Select incident ID**
4. **Review patch in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot timeline`](timeline.md) | Build incident timeline |
| [`errpilot share`](share.md) | Export incident report |
| [`errpilot heal`](heal.md) | Self-healing with validation |

---

<div align="center">

**Ready to apply fixes?** [Preview your first patch](#examples) 🚀

</div>
