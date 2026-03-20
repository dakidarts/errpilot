# `errpilot explain` — Runtime Error Explanation

**Explain the latest runtime failure from pilot storage with AI-powered analysis.**

---

## Synopsis

```bash
errpilot explain [target] [options]
```

---

## Description

The `explain` command provides detailed explanations of runtime errors:

- **Last error analysis** — Explain the most recent runtime failure
- **Event-specific** — Target specific runtime event IDs
- **AI-powered** — Optional provider-backed deeper analysis
- **Simple mode** — Concise root-cause + fix output
- **Confidence scoring** — Understand analysis confidence

Use `explain` to:
- Get plain-English explanations of runtime errors
- Understand root causes with AI assistance
- Generate fix suggestions for specific errors
- Share error context with team members

---

## Usage

### Explain Last Error

```bash
# Explain most recent error
errpilot explain

# Default target is last-error
errpilot explain last-error

# Simple concise output
errpilot explain --simple
```

---

### Explain Specific Event

```bash
# Explain by event ID
errpilot explain 1710849780-a1b2c3

# Explain with AI analysis
errpilot explain 1710849780-a1b2c3 --ai

# Explain with provider override
errpilot explain --ai --provider openai --model gpt-4.1-mini
```

---

### AI-Powered Analysis

```bash
# Run provider-backed deeper analysis
errpilot explain --ai

# With specific provider
errpilot explain --ai --provider anthropic --model claude-sonnet-4-20250514

# With API key override
errpilot explain --ai --api-key sk-...
```

---

### JSON Output

```bash
# Structured JSON for automation
errpilot explain --json

# With AI analysis
errpilot explain --ai --json
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--simple` | Concise root-cause + fix output | Disabled |
| `--ai` | Run provider-backed deeper analysis | Disabled |
| `--provider <provider>` | LLM provider override | Configured |
| `--model <model>` | LLM model override | Configured |
| `--api-key <key>` | API key override | — |
| `--base-url <url>` | Base URL override | — |
| `--workspace <path>` | Workspace root | Current dir |
| `--json` | Output structured JSON | Disabled |
| `--no-cache` | Disable response cache | Cache enabled |

---

## Targets

| Target | Description |
|--------|-------------|
| `last-error` | Most recent runtime event (default) |
| `<event-id>` | Specific event ID from pilot store |
| `<incident-id>` | Incident ID for post-mortem analysis |

---

## How Explain Works

### Standard Explanation Flow

```
┌─────────────────────────────────────────────────────────┐
│  Load Error from Pilot Store                            │
│  1. Fetch event from runtime-store.json                 │
│  2. Extract error block, location, severity             │
│  3. Get cluster context if available                    │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Generate Explanation                                   │
│  1. Format error context                                │
│  2. Apply heuristic rules for classification            │
│  3. Generate root-cause hypothesis                      │
│  4. Suggest fix patterns                                │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Output                                                 │
│  - Error type and location                              │
│  - Root cause explanation                               │
│  - Fix suggestions                                      │
│  - Related tips                                         │
└─────────────────────────────────────────────────────────┘
```

---

### AI-Powered Analysis Flow

```
┌─────────────────────────────────────────────────────────┐
│  Load Error + Build Prompt                              │
│  1. Fetch event from pilot store                        │
│  2. Build analysis prompt with context                  │
│  3. Include code snippets if available                  │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Provider Analysis                                      │
│  1. Send prompt to LLM provider                         │
│  2. Receive detailed analysis                           │
│  3. Parse response for structured output                │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Enhanced Output                                        │
│  - Deeper root cause analysis                           │
│  - Context-aware fix suggestions                        │
│  - Code examples                                        │
│  - Prevention tips                                      │
└─────────────────────────────────────────────────────────┘
```

---

## Examples

### Quick Explanation

```bash
# Explain last error
errpilot explain

# Output:
# 🔍 Error Explanation
# ─────────────────────────────────────
# 
# Error: TypeError: Cannot read property 'x' of undefined
# Location: app.js:42 in handleNullCheck
# Severity: error
# First seen: 2025-03-19T10:30:00.000Z
# Occurrences: 23
# 
# 🧠 Root Cause:
# A nullable object is used without a guard or contract check.
# The function handleNullCheck accesses property 'x' without
# verifying the object is not null or undefined.
# 
# 💡 Fix:
# Add a null/type guard before accessing the property:
# 
#   function handleNullCheck(value) {
# +   if (value === null || value === undefined) {
# +     return undefined;
# +   }
#     return value.x;
#   }
# 
# 🔗 Prevention:
# - Enable TypeScript strict null checks
# - Use optional chaining (?.) for safe access
# - Add runtime validation at API boundaries
```

---

### Simple Mode

```bash
# Concise output
errpilot explain --simple

# Output:
# TypeError: Cannot read property 'x' of undefined
# Root cause: Null object accessed without guard
# Fix: Add null check before property access at app.js:42
# Prevention: Enable strict null checks, use optional chaining
```

---

### AI-Powered Deep Analysis

```bash
# Run AI analysis
errpilot explain --ai

# With specific provider
errpilot explain --ai --provider openai --model gpt-4.1-mini

# Output includes:
# - Detailed code analysis
# - Multiple fix options
# - Edge case considerations
# - Related patterns to check
```

---

### Specific Event

```bash
# Explain by event ID
errpilot explain 1710849780-a1b2c3

# With AI
errpilot explain 1710849780-a1b2c3 --ai

# Get event ID from tail
errpilot tail --json | jq '.[0].id'
```

---

## Example Output

### Standard Explanation

```
  🔍 Error Explanation
  ─────────────────────────────────────
  
  Error: TypeError: Cannot read property 'x' of undefined
  Location: app.js:42 in handleNullCheck
  Severity: error
  First seen: 2025-03-19T10:30:00.000Z
  Last seen: 2025-03-19T14:45:00.000Z
  Occurrences: 23
  Cluster: fp_1a2b3c4d
  
  🧠 Root Cause:
  A nullable object is used without a guard or contract check.
  The function handleNullCheck accesses property 'x' without
  verifying the object is not null or undefined.
  
  This is a common JavaScript/TypeScript error pattern where:
  1. An API returns null/undefined unexpectedly
  2. Function parameters aren't validated
  3. Optional properties are accessed without checks
  
  💡 Fix:
  Add a null/type guard before accessing the property:
  
    function handleNullCheck(value) {
  +   if (value === null || value === undefined) {
  +     return undefined;
  +   }
      return value.x;
    }
  
  Alternative with optional chaining:
  
    function handleNullCheck(value) {
      return value?.x;
    }
  
  🔗 Prevention:
  - Enable TypeScript strict null checks
  - Use optional chaining (?.) for safe access
  - Add runtime validation at API boundaries
  - Consider using a schema validation library
  
  📊 Confidence: High
  This is a well-known error pattern with established fixes.
```

---

### AI-Powered Output

```
  🤖 AI-Powered Analysis
  ─────────────────────────────────────
  
  Error: TypeError: Cannot read property 'x' of undefined
  
  📋 Analysis:
  The error occurs in handleNullCheck when value is null or undefined.
  This suggests an upstream data flow issue where:
  
  1. The caller may not be validating API responses
  2. Default values aren't being provided
  3. Type contracts aren't enforced at boundaries
  
  🔧 Recommended Fixes (ranked):
  
  1. [Defensive] Add null guard (shown above)
     - Pros: Simple, immediate fix
     - Cons: Doesn't address root cause
  
  2. [Upstream] Validate at API boundary
     - Add schema validation for incoming data
     - Use libraries like Zod or Joi
     - Ensures data shape before it reaches business logic
  
  3. [Type-safe] Enable TypeScript strict mode
     - Configure tsconfig.json: "strictNullChecks": true
     - Catch at compile time instead of runtime
     - Best long-term solution
  
  🔍 Related Issues to Check:
  - Check other calls to handleNullCheck
  - Review API response handling in caller functions
  - Look for similar patterns in codebase
  
  💭 Confidence: 85%
  Based on error pattern analysis and code context.
```

---

### JSON Output

```json
{
  "eventId": "1710849780-a1b2c3",
  "error": {
    "type": "TypeError",
    "message": "Cannot read property 'x' of undefined",
    "location": {
      "file": "app.js",
      "line": 42,
      "function": "handleNullCheck"
    },
    "severity": "error"
  },
  "explanation": {
    "rootCause": "A nullable object is used without a guard.",
    "fix": "Add null check before property access",
    "prevention": [
      "Enable TypeScript strict null checks",
      "Use optional chaining"
    ]
  },
  "cluster": {
    "id": "fp_1a2b3c4d",
    "occurrences": 23,
    "firstSeen": "2025-03-19T10:30:00.000Z",
    "lastSeen": "2025-03-19T14:45:00.000Z"
  },
  "confidence": {
    "score": 0.92,
    "level": "high"
  }
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Explanation generated successfully |
| `1` | No error found or analysis failed |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `explainDefaultMode` | Default explanation mode | `standard` |
| `explainAiProvider` | Default AI provider | Configured |
| `explainAiModel` | Default AI model | Configured |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_EXPLAIN_AI` | Enable AI by default |
| `ERRPILOT_EXPLAIN_PROVIDER` | Default provider |
| `ERRPILOT_EXPLAIN_MODEL` | Default model |

---

## Best Practices

### When to Use Standard Mode

- Quick error understanding
- Well-known error patterns
- CI/CD automation
- When speed is priority

---

### When to Use AI Mode

- Complex or unfamiliar errors
- Need detailed code suggestions
- Multiple potential fixes
- Educational/team sharing purposes

---

### Explanation Sharing

```bash
# Generate shareable explanation
errpilot explain --json > error-explanation.json

# Create markdown report
errpilot explain --ai | tee error-report.md

# Share with team
errpilot explain --json | gh gist create -d "Error Explanation"
```

---

## Integration Patterns

### CI Error Reporting

```yaml
# .github/workflows/error-report.yml
jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Tests
        run: npm test 2>&1 | tee test.log
      
      - name: Import Errors
        run: errpilot pilot import docker test-runner
      
      - name: Explain Critical Errors
        run: |
          errpilot explain --severity critical --json > critical-errors.json
      
      - name: Upload Report
        uses: actions/upload-artifact@v4
        with:
          name: error-reports
          path: critical-errors.json
```

---

### Team Knowledge Base

```bash
#!/bin/bash
# scripts/build-error-kb.sh

# Get all unique error clusters
errpilot pilot status --json | jq '.topClusters' | while read cluster; do
  ID=$(echo $cluster | jq -r '.clusterId')
  
  # Generate explanation for each
  errpilot explain $ID --ai --json >> error-kb.jsonl
done

echo "Error knowledge base built: error-kb.jsonl"
```

---

### Pre-commit Error Check

```bash
#!/bin/bash
# .git/hooks/pre-commit

# Check for new critical errors
CRITICAL_COUNT=$(errpilot tail --severity critical --json | jq 'length')

if [ "$CRITICAL_COUNT" -gt 0 ]; then
  echo "⚠️  $CRITICAL_COUNT critical errors found"
  echo ""
  echo "Explaining most recent:"
  errpilot explain --simple
  echo ""
  echo "Consider fixing before commit"
fi
```

---

## Troubleshooting

### No Error Available

**Problem:** "No runtime event available"

**Solutions:**
1. Run `errpilot pilot start` to ingest errors
2. Run `errpilot tail <logfile>` to import logs
3. Check pilot store: `errpilot pilot status`

---

### AI Analysis Fails

**Problem:** Provider returns error or timeout.

**Solutions:**
1. Check provider configuration
2. Verify API key is set
3. Try different provider/model
4. Use standard mode without `--ai`

---

### Low Confidence Score

**Problem:** Explanation shows low confidence.

**Solutions:**
1. Provide more error context
2. Include full stack trace
3. Use AI mode for deeper analysis
4. Check related errors in cluster

---

## VS Code Extension

### Commands

- **ErrPilot: Pilot Explain** — Explain last runtime error
- **ErrPilot: Explain Confidence** — Show why confidence score

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Pilot Explain**
3. **View explanation in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot tail`](tail.md) | View recent errors |
| [`errpilot pilot`](pilot.md) | Runtime monitoring |
| [`errpilot timeline`](timeline.md) | Incident timeline |
| [`errpilot share`](share.md) | Export incident report |

---

<div align="center">

**Ready to understand errors?** [Explain your first error](#usage) 🚀

</div>
