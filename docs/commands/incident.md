# `errpilot incident` — Incident Analysis

**Ingest incident payloads and run failing-test-first fix analysis.**

---

## Synopsis

```bash
errpilot incident ./incident.json
errpilot incident https://example.com/sentry-event.json --json
errpilot incident ./error.log --fix-mode
```

---

## Description

The `incident` command processes incident data from:

- **JSON payloads** — Sentry, Datadog, New Relic, custom formats
- **Error logs** — Plain text error output
- **Incident URLs** — Direct links to incident tracking systems

It automatically:
1. **Extracts error context** — Parses structured or unstructured data
2. **Injects failing-test-first instructions** — TDD-style fix approach
3. **Generates reproducible test cases** — Before proposing fixes
4. **Proposes minimal patches** — With validation and rollback notes

---

## Usage

### Analyze Local JSON File

```bash
# Sentry-style incident
errpilot incident ./sentry-event.json

# Custom incident format
errpilot incident ./incident.json

# Plain error log
errpilot incident ./error.log
```

---

### Analyze Remote Incident

```bash
# Sentry event URL
errpilot incident https://sentry.io/api/0/projects/org/project/events/123/

# Custom incident API
errpilot incident https://api.example.com/incidents/456

# With JSON output
errpilot incident https://sentry.io/api/... --json
```

---

### With Fix Mode

```bash
# Generate fix with failing test first
errpilot incident ./incident.json --fix-mode

# Apply the fix
errpilot incident ./incident.json --fix-mode --apply
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--fix-mode` | Enable failing-test-first fix generation | Disabled |
| `--apply` | Apply generated patch (fix-mode only) | Disabled |
| `--test <cmd>` | Run test after applying (fix-mode only) | — |
| `--provider <provider>` | LLM provider to use | Configured |
| `--model <model>` | LLM model name | Configured |
| `--api-key <key>` | Override API key | — |
| `--base-url <url>` | Override API base URL | — |
| `--json` | Output structured JSON | Disabled |
| `--debug` | Show debug metadata | Disabled |
| `--no-cache` | Disable response cache | Cache enabled |

---

## Supported Formats

### Sentry Events

```json
{
  "id": "123456",
  "title": "TypeError: Cannot read property 'x' of undefined",
  "exception": {
    "values": [
      {
        "type": "TypeError",
        "value": "Cannot read property 'x' of undefined",
        "stacktrace": {
          "frames": [
            {
              "filename": "src/utils.js",
              "lineno": 42,
              "function": "handleNullCheck",
              "context_line": "  return value.x;",
              "pre_context": ["function handleNullCheck(value) {", "  if (!value) return;"],
              "post_context": ["}", ""]
            }
          ]
        }
      }
    ]
  },
  "request": {
    "url": "https://example.com/api/users",
    "method": "POST"
  },
  "tags": {
    "level": "error",
    "environment": "production"
  }
}
```

---

### Generic Error JSON

```json
{
  "error": {
    "type": "TypeError",
    "message": "Cannot read property 'x' of undefined",
    "stack": "TypeError: Cannot read property 'x' of undefined\n    at handleNullCheck (src/utils.js:42:3)\n    at processRequest (src/api/handler.js:89:12)"
  },
  "context": {
    "file": "src/utils.js",
    "line": 42,
    "function": "handleNullCheck"
  }
}
```

---

### Plain Text Logs

```
TypeError: Cannot read property 'x' of undefined
    at handleNullCheck (/app/src/utils.js:42:3)
    at processRequest (/app/src/api/handler.js:89:12)
    at Layer.handle (/app/node_modules/express/lib/router/layer.js:95:5)
    at next (/app/node_modules/express/lib/router/route.js:137:13)
```

---

## How It Works

### Incident Processing Flow

```
┌─────────────────────────────────────────────────────────┐
│  Load Incident                                          │
│  1. Fetch from URL or read local file                   │
│  2. Parse JSON or extract from plain text               │
│  3. Extract error type, message, stack trace            │
│  4. Identify file/line/function context                 │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Build Failing-Test-First Prompt                        │
│  1. Include incident excerpt                            │
│  2. Add TDD instructions:                               │
│     - Step 1: Write reproducible failing test           │
│     - Step 2: Propose minimal patch                     │
│     - Step 3: Include validation notes                  │
│  3. Add rollback instructions                           │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Generate Fix                                           │
│  1. Send enriched prompt to LLM                         │
│  2. Extract test case from response                     │
│  3. Extract patch from response                         │
│  4. Format output with citations                        │
└─────────────────────────────────────────────────────────┘
```

---

## Examples

### Sentry Incident

```bash
# Analyze Sentry event
errpilot incident https://sentry.io/api/0/projects/org/project/events/123/

# Output includes:
# - Error type and message
# - Stack trace analysis
# - File/line context
# - Failing test suggestion
# - Minimal patch proposal
```

---

### Local Incident File

```bash
# Save incident to file
cat > incident.json << 'EOF'
{
  "exception": {
    "values": [{
      "type": "TypeError",
      "value": "Cannot read property 'x' of undefined",
      "stacktrace": {
        "frames": [{
          "filename": "src/utils.js",
          "lineno": 42,
          "function": "handleNullCheck"
        }]
      }
    }]
  }
}
EOF

# Analyze
errpilot incident ./incident.json
```

---

### Production Error Log

```bash
# Pipe production error directly
kubectl logs -l app=myapp --tail=100 | grep -A 20 "TypeError" | errpilot incident -

# Or save and analyze
kubectl logs -l app=myapp --tail=100 > error.log
errpilot incident ./error.log
```

---

### With Fix Generation

```bash
# Generate fix with failing test first
errpilot incident ./incident.json --fix-mode

# Apply fix and run tests
errpilot incident ./incident.json --fix-mode --apply --test "npm test"
```

---

## Example Output

### Standard Analysis

```
  🚨 Incident Analysis
  ─────────────────────────────────────
  Source: ./sentry-event.json
  Error: TypeError: Cannot read property 'x' of undefined
  Location: src/utils.js:42 in handleNullCheck
  
  📋 Incident Summary
  ─────────────────────────────────────
  Environment: production
  URL: https://example.com/api/users
  Method: POST
  Tags: level=error
  
  🔍 Stack Trace Analysis
  ─────────────────────────────────────
  1. handleNullCheck (src/utils.js:42)
     ← Error origin
  2. processRequest (src/api/handler.js:89)
     ← Called from
  3. Layer.handle (node_modules/express/...)
     ← Express router
  
  💡 Fix Suggestions
  ─────────────────────────────────────
  1. Add null check before property access
  2. Use optional chaining (?.)
  3. Validate input at function boundary
  
  🧪 Failing Test (Suggested)
  ─────────────────────────────────────
  test('handles null input in handleNullCheck', () => {
    expect(() => handleNullCheck(null)).not.toThrow();
    expect(handleNullCheck(null)).toBeUndefined();
  });
```

---

### Fix Mode Output

```
  🔧 Incident Fix Mode
  ─────────────────────────────────────
  Source: ./incident.json
  
  Step 1: Failing Test
  ─────────────────────────────────────
  test('handleNullCheck handles null/undefined', () => {
    expect(() => handleNullCheck(null)).not.toThrow();
    expect(() => handleNullCheck(undefined)).not.toThrow();
    expect(handleNullCheck(null)).toBeUndefined();
    expect(handleNullCheck(undefined)).toBeUndefined();
  });
  
  Step 2: Proposed Patch
  ─────────────────────────────────────
  --- a/src/utils.js
  +++ b/src/utils.js
  @@ -39,7 +39,10 @@
    * @returns {Object} Processed value
    */
   function handleNullCheck(value) {
  -  return value.x;
  +  if (value === null || value === undefined) {
  +    return undefined;
  +  }
  +  return value.x;
   }
  
  📁 Patched Files:
  - src/utils.js (3 additions)
  
  Step 3: Validation Notes
  ─────────────────────────────────────
  - Run existing tests to ensure no regressions
  - Add new test case for null/undefined handling
  - Consider adding TypeScript strict null checks
  
  Rollback Plan:
  - Revert commit or run: git checkout HEAD~1 src/utils.js
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Incident analysis completed successfully |
| `1` | Analysis failed or invalid input |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `incidentAutoFixMode` | Default to fix-mode | `false` |
| `incidentTestCommand` | Default test command for fix-mode | `""` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_INCIDENT_FIX_MODE` | Enable fix-mode by default |
| `ERRPILOT_INCIDENT_TEST_CMD` | Default test command |

---

## Best Practices

### Incident Data

**Include in incidents:**
- Full stack traces
- File paths and line numbers
- Request/context data
- Environment information
- Error type and message

**Avoid:**
- Truncated stack traces
- Sanitized paths (makes context harder)
- Missing error types

---

### Fix Mode Usage

**When to use fix-mode:**
- Clear, reproducible errors
- Well-defined failure cases
- Testable code paths

**When to use standard mode:**
- Exploratory analysis
- Complex multi-error incidents
- Non-code incidents (config, infra)

---

### Test-First Approach

**Good failing tests:**
- Reproduce the exact error
- Are minimal and focused
- Can be run independently
- Have clear pass/fail criteria

**Example:**
```javascript
// Good: Specific and reproducible
test('handleNullCheck throws TypeError for null', () => {
  expect(() => handleNullCheck(null))
    .toThrow(TypeError);
});

// Bad: Too vague
test('handles errors', () => {
  // What errors? How to reproduce?
});
```

---

## Integration Patterns

### Sentry Integration

```bash
# Add to CI/CD for auto-analysis
# .github/workflows/sentry-analysis.yml
jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Fetch Sentry Event
        run: |
          curl -H "Authorization: Bearer ${{ secrets.SENTRY_TOKEN }}" \
            "https://sentry.io/api/0/projects/${{ secrets.SENTRY_ORG }}/${{ secrets.SENTRY_PROJECT }}/events/${{ github.event.inputs.event_id }}/" \
            > sentry-event.json
      
      - name: Analyze Incident
        run: |
          errpilot incident ./sentry-event.json --fix-mode \
            --test "npm test" \
            --apply
```

---

### Datadog Integration

```bash
# Fetch Datadog error log
curl -X GET "https://api.datadoghq.com/api/v2/logs/events" \
  -H "DD-API-KEY: $DD_API_KEY" \
  -d "{\"filter\":{\"query\":\"status:error @service:myapp\"}}" \
  | jq '.data[0]' > incident.json

# Analyze
errpilot incident ./incident.json
```

---

### Custom Incident API

```bash
# Fetch from internal incident system
curl -H "Authorization: Bearer $INCIDENT_TOKEN" \
  "https://incidents.example.com/api/v1/$INCIDENT_ID" \
  | jq '.error_payload' > incident.json

# Analyze with fix
errpilot incident ./incident.json --fix-mode --apply --test "pytest tests/"
```

---

## Troubleshooting

### Invalid JSON

**Problem:** "Failed to parse incident JSON"

**Solutions:**
1. Validate JSON syntax: `jq . incident.json`
2. Check file encoding (UTF-8)
3. Ensure file is not empty

---

### Missing Error Context

**Problem:** Analysis lacks context for good suggestions.

**Solutions:**
1. Include full stack traces
2. Add file paths and line numbers
3. Include request/context data
4. Use `--context` to add relevant files

---

### Fix Mode Not Generating Test

**Problem:** No failing test in output.

**Solutions:**
1. Ensure error is reproducible
2. Check error has clear failure condition
3. Try stronger model for complex cases

---

### URL Fetch Failed

**Problem:** Can't fetch incident from URL.

**Solutions:**
1. Check URL is accessible
2. Verify authentication (API keys)
3. Download and use local file instead

---

## VS Code Extension

### Commands

- **ErrPilot: Analyze Incident** — Open incident analysis panel
- **ErrPilot: Incident from URL** — Fetch and analyze from URL

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Analyze Incident**
3. **Enter URL or file path**
4. **View analysis in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot fix`](fix.md) | Generate fixes from errors |
| [`errpilot heal`](heal.md) | Self-healing with validation |
| [`errpilot eval`](eval.md) | Evaluate fix quality |

---

## Resources

- [Sentry API Documentation](https://docs.sentry.io/api/)
- [Datadog Logs API](https://docs.datadoghq.com/api/latest/logs/)
- [OpenTelemetry Incident Format](https://opentelemetry.io/)

---

<div align="center">

**Ready for incident-driven fixes?** [Analyze your first incident](#usage) 🚀

</div>
