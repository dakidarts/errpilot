# `errpilot share` — Incident Report Export

**Export redacted, shareable incident reports with root cause, fix plan, and error context.**

---

## Synopsis

```bash
errpilot share <incident-id> [options]
```

---

## Description

The `share` command generates shareable incident reports:

- **Redacted output** — Scrubs secrets, IPs, and sensitive data
- **Complete context** — Includes root cause, fix plan, blast radius
- **Multiple formats** — Markdown report or structured JSON
- **Gist integration** — Optional GitHub Gist publishing
- **Email redaction** — Optional PII removal

Use `share` to:
- Share incident details with team members
- Create post-mortem documentation
- Export error context for external help
- Generate audit-ready reports

---

## Usage

### Basic Share

```bash
# Export incident report
errpilot share 1761234567890-ab12cd

# With redaction (default)
errpilot share 1761234567890-ab12cd --redact
```

---

### With Gist Publishing

```bash
# Publish as GitHub Gist
errpilot share 1761234567890-ab12cd --redact --gist

# With custom description
errpilot share 1761234567890-ab12cd --redact --gist --description "Production API Error"
```

---

### Custom Output

```bash
# Custom output file
errpilot share 1761234567890-ab12cd --redact --out incident-report.md

# JSON format
errpilot share 1761234567890-ab12cd --json
```

---

### Email Redaction

```bash
# Redact emails in addition to secrets
errpilot share 1761234567890-ab12cd --redact --redact-emails
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--redact` | Redact secrets/IPs | Enabled |
| `--redact-emails` | Redact email addresses | Disabled |
| `--gist` | Publish via `gh gist create` | Disabled |
| `--description <text>` | Gist description | "ErrPilot Incident Report" |
| `--out <file>` | Custom output path | `incident-<id>.md` |
| `--json` | Output structured JSON | Disabled |
| `--no-timeline` | Skip timeline section | Disabled |
| `--no-fix-plan` | Skip fix plan section | Disabled |

---

## Redaction Rules

### Always Redacted

| Pattern | Replacement |
|---------|-------------|
| API keys (`sk-*`, `pk-*`) | `[REDACTED_API_KEY]` |
| AWS keys (`AKIA*`) | `[REDACTED_AWS_KEY]` |
| Private IPs (`10.*`, `192.168.*`) | `[REDACTED_IP]` |
| Passwords in URLs | `://[REDACTED]:[REDACTED]@` |
| JWT tokens | `[REDACTED_JWT]` |
| SSH keys | `[REDACTED_SSH_KEY]` |

### Optional Redaction

| Pattern | Flag | Replacement |
|---------|------|-------------|
| Email addresses | `--redact-emails` | `[REDACTED_EMAIL]` |
| Phone numbers | `--redact` | `[REDACTED_PHONE]` |
| Credit cards | `--redact` | `[REDACTED_CC]` |
| SSN | `--redact` | `[REDACTED_SSN]` |

---

## Report Structure

### Markdown Report

```markdown
# ErrPilot Incident Report

## Summary
- **Incident ID:** 1761234567890-ab12cd
- **Severity:** error
- **First Seen:** 2025-03-19T10:30:00.000Z
- **Last Seen:** 2025-03-19T14:45:00.000Z
- **Occurrences:** 23

## Error
```
TypeError: Cannot read property 'x' of undefined
    at handleNullCheck (app.js:42:3)
```

## Root Cause
A nullable object is used without a guard or contract check.

## Fix Plan
1. Add null check before property access
2. Enable TypeScript strict null checks
3. Add upstream validation

## Blast Radius
- **Files affected:** 2
- **Functions impacted:** 3
- **Estimated users:** unknown

## Timeline
- 10:30:00 - First occurrence detected
- 10:35:00 - Cluster identified
- 14:45:00 - Last occurrence (ongoing)

## Recommendations
- Add runtime validation
- Enable strict TypeScript mode
- Add monitoring for null values
```

---

## Examples

### Export for Team Sharing

```bash
# Generate redacted report
errpilot share 1761234567890-ab12cd --redact

# Save to specific file
errpilot share 1761234567890-ab12cd --redact --out team-report.md

# Share via gist
errpilot share 1761234567890-ab12cd --redact --gist
```

---

### Export for External Help

```bash
# Redact everything for public sharing
errpilot share 1761234567890-ab12cd \
  --redact \
  --redact-emails \
  --out public-report.md

# Create gist for Stack Overflow
errpilot share 1761234567890-ab12cd \
  --redact \
  --redact-emails \
  --gist \
  --description "Help with TypeError in Node.js"
```

---

### Export for Audit

```bash
# Full report with timeline
errpilot share 1761234567890-ab12cd \
  --redact \
  --out audit-report.md

# JSON for programmatic processing
errpilot share 1761234567890-ab12cd \
  --redact \
  --json \
  > audit-report.json
```

---

## Example Output

### Markdown Output

```markdown
# ErrPilot Incident Report

Generated: 2025-03-19T15:00:00.000Z

## Summary

| Field | Value |
|-------|-------|
| Incident ID | 1761234567890-ab12cd |
| Severity | error |
| First Seen | 2025-03-19T10:30:00.000Z |
| Last Seen | 2025-03-19T14:45:00.000Z |
| Occurrences | 23 |
| Status | Ongoing |

## Error

```javascript
TypeError: Cannot read property 'x' of undefined
    at handleNullCheck (/app/src/app.js:42:3)
    at processRequest (/app/src/api/handler.js:89:12)
```

## Root Cause

A nullable object is used without a guard or contract check. The function `handleNullCheck` accesses property 'x' without verifying the object is not null or undefined.

## Fix Plan

### Immediate Fix
```diff
function handleNullCheck(value) {
+  if (value === null || value === undefined) {
+    return undefined;
+  }
  return value.x;
}
```

### Long-term Prevention
1. Enable TypeScript strict null checks
2. Add schema validation at API boundaries
3. Use optional chaining (?.) consistently

## Blast Radius

- **Files affected:** 2
  - `src/app.js`
  - `src/api/handler.js`
- **Functions impacted:** 3
  - `handleNullCheck`
  - `processRequest`
  - `validateInput`
- **Severity distribution:**
  - Critical: 0
  - Error: 23
  - Warning: 0

## Timeline

| Time | Event |
|------|-------|
| 2025-03-19T10:30:00Z | First occurrence |
| 2025-03-19T10:35:00Z | Cluster identified |
| 2025-03-19T12:00:00Z | Spike detected (8 occurrences) |
| 2025-03-19T14:45:00Z | Last occurrence |

## Recommendations

1. **Immediate:** Add null guard to `handleNullCheck`
2. **Short-term:** Review all API response handling
3. **Long-term:** Enable strict TypeScript configuration

---

*Report generated by ErrPilot • https://errpilot.com*
```

---

### JSON Output

```json
{
  "incidentId": "1761234567890-ab12cd",
  "generatedAt": "2025-03-19T15:00:00.000Z",
  "summary": {
    "severity": "error",
    "firstSeen": "2025-03-19T10:30:00.000Z",
    "lastSeen": "2025-03-19T14:45:00.000Z",
    "occurrences": 23,
    "status": "ongoing"
  },
  "error": {
    "type": "TypeError",
    "message": "Cannot read property 'x' of undefined",
    "location": {
      "file": "src/app.js",
      "line": 42,
      "function": "handleNullCheck"
    }
  },
  "rootCause": "A nullable object is used without a guard.",
  "fixPlan": {
    "immediate": "Add null check before property access",
    "longTerm": [
      "Enable TypeScript strict null checks",
      "Add schema validation at API boundaries"
    ]
  },
  "blastRadius": {
    "filesAffected": 2,
    "functionsImpacted": 3,
    "severityDistribution": {
      "critical": 0,
      "error": 23,
      "warning": 0
    }
  },
  "timeline": {
    "events": [
      {
        "ts": "2025-03-19T10:30:00.000Z",
        "event": "First occurrence"
      },
      {
        "ts": "2025-03-19T14:45:00.000Z",
        "event": "Last occurrence"
      }
    ]
  },
  "recommendations": [
    "Add null guard to handleNullCheck",
    "Review all API response handling",
    "Enable strict TypeScript configuration"
  ],
  "redaction": {
    "enabled": true,
    "emailsRedacted": false,
    "itemsRedacted": 0
  }
}
```

---

### Gist Output

```
✓ Gist created: https://gist.github.com/abc123def456

Incident report published to:
https://gist.github.com/abc123def456

Share this link with your team or attach to support tickets.
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Report exported successfully |
| `1` | Incident not found or export failed |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `shareDefaultRedact` | Default redaction behavior | `true` |
| `shareGistDescription` | Default gist description | "ErrPilot Incident Report" |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_SHARE_REDACT` | Default redaction |
| `GH_TOKEN` | GitHub token for gist creation |

---

## Best Practices

### Team Sharing

```bash
# Generate redacted report for team
errpilot share <id> --redact --out team-report.md

# Share via Slack/Teams
cat team-report.md | slack-cli -c #incidents
```

---

### External Support

```bash
# Maximum redaction for public sharing
errpilot share <id> \
  --redact \
  --redact-emails \
  --out public-report.md

# Create gist for support ticket
errpilot share <id> \
  --redact \
  --redact-emails \
  --gist \
  --description "Support Case #12345"
```

---

### Audit Trail

```bash
# Generate audit report
errpilot share <id> \
  --redact \
  --json \
  > audit-$(date +%Y%m%d).json

# Commit to audit log
git add audit-*.json
git commit -m "audit: incident $(date +%Y%m%d)"
```

---

## Integration Patterns

### Incident Response Workflow

```bash
#!/bin/bash
# scripts/incident-report.sh

INCIDENT_ID=$1

if [ -z "$INCIDENT_ID" ]; then
  echo "Usage: incident-report.sh <incident-id>"
  exit 1
fi

# Generate report
errpilot share "$INCIDENT_ID" \
  --redact \
  --out "incidents/$INCIDENT_ID.md"

# Create gist for sharing
GIST_URL=$(errpilot share "$INCIDENT_ID" \
  --redact \
  --gist \
  --description "Incident $INCIDENT_ID" \
  | grep "https://" | head -1)

# Update incident tracker
echo "Report: incidents/$INCIDENT_ID.md"
echo "Gist: $GIST_URL"
```

---

### GitHub Actions

```yaml
# .github/workflows/incident-report.yml
name: Incident Report

on:
  workflow_dispatch:
    inputs:
      incident_id:
        description: 'Incident ID'
        required: true

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Generate Report
        run: |
          errpilot share ${{ github.event.inputs.incident_id }} \
            --redact \
            --out incident-report.md
      
      - name: Upload Report
        uses: actions/upload-artifact@v4
        with:
          name: incident-report
          path: incident-report.md
```

---

## Troubleshooting

### Incident Not Found

**Problem:** "Incident ID not found"

**Solutions:**
1. Check incident ID format
2. Verify pilot store: `errpilot pilot status`
3. List events: `errpilot tail --json`

---

### Gist Creation Failed

**Problem:** "Failed to create gist"

**Solutions:**
1. Install GitHub CLI: `gh auth login`
2. Set GH_TOKEN environment variable
3. Check network connectivity
4. Verify gist permissions

---

### Redaction Too Aggressive

**Problem:** Important data redacted.

**Solutions:**
1. Disable redaction: `--no-redact` (not recommended for sharing)
2. Review redaction patterns
3. Manually edit output file

---

## VS Code Extension

### Commands

- **ErrPilot: Share Incident** — Export incident report

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Share Incident**
3. **Select incident ID**
4. **Choose export options**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot timeline`](timeline.md) | Build incident timeline |
| [`errpilot patch`](patch.md) | Preview incident patch |
| [`errpilot explain`](explain.md) | Explain incident error |

---

<div align="center">

**Ready to share incidents?** [Export your first report](#usage) 🚀

</div>
