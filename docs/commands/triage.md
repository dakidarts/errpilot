# `errpilot triage`

Inspect and manage multi-agent triage observability history.

## Synopsis

```bash
errpilot triage
errpilot triage --section summary
errpilot triage --section recent --recent 25
errpilot triage --provider openai --profile deep
errpilot triage --clear
errpilot triage --json
```

## Description

The `triage` command provides comprehensive visibility into multi-agent triage operations. It tracks the parallel lane execution, consensus generation, and success rates across different providers, models, profiles, and environments.

## Key Options

- `--section <all|summary|providers|modes|profiles|environments|recent|top>` - Specify which observability section to display
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--mode <analyze|fix>` - Filter by operation mode
- `--profile <auto|lean|standard|deep>` - Filter by triage profile
- `--environment <auto|dev|prod>` - Filter by environment
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all triage history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate triage statistics including:
- **total**: Total triage operations recorded
- **withFailures**: Operations with at least one failed lane
- **laneCount**: Total lanes executed across all operations
- **failedLanes**: Total lanes that failed
- **laneFailureRate**: Ratio of failed lanes to total lanes
- **modes**: Number of unique modes tracked
- **environments**: Number of unique environments
- **profiles**: Number of unique profiles
- **providers**: Number of unique providers
- **models**: Number of unique models
- **lastSeen**: Timestamp of most recent triage operation

### `providers`
Breakdown by LLM provider (e.g., `openai`, `anthropic`, `ollama`), showing:
- Total triage operations
- Failed lanes count
- Total lane count
- Lane failure rate

### `modes`
Breakdown by operation mode:
- **analyze**: Diagnostic and analysis mode
- **fix**: Fix generation mode

Each shows operation counts, lane failures, and failure rates.

### `profiles`
Breakdown by triage profile:
- **auto**: Automatic profile selection
- **lean**: Minimal lanes (root_cause, fix_plan)
- **standard**: Default lanes (root_cause, fix_plan, risk_review)
- **deep**: Full lanes (all 6 lanes)

Each shows operation counts, lane failures, and failure rates.

### `environments`
Breakdown by environment:
- **auto**: Auto-detected environment
- **dev**: Development environment
- **prod**: Production environment

Each shows operation counts, lane failures, and failure rates.

### `recent`
Lists the most recent triage operations with full details:
- Timestamp
- Mode (analyze/fix)
- Environment (auto/dev/prod)
- Profile (auto/lean/standard/deep)
- Provider and model
- Lane count
- Failed lanes count
- Latency in milliseconds
- Consensus output size in characters
- Lane names executed
- Status (ok/partial)

### `top`
Shows the top modes, profiles, environments, and providers ranked by total operations.

## Features

### Multi-Agent Lane Architecture

The triage system uses parallel "lanes" for comprehensive incident analysis:

| Lane | Description | Prompt Focus |
|------|-------------|--------------|
| `root_cause` | Root Cause Lane | Identify likely root cause(s), strongest evidence, and deterministic reproduction checks |
| `fix_plan` | Fix Plan Lane | Propose a minimal-risk fix plan with ordered implementation steps and quick verification |
| `risk_review` | Risk Review Lane | Assess regression/security risk and mandatory pre/post-change safeguards |
| `validation_gates` | Validation Gates Lane | Define concrete validation gates (syntax/lint/tests/runtime checks) before and after applying changes |
| `rollout_strategy` | Rollout Strategy Lane | Define staged rollout, rollback triggers, and operational handoff notes for safe deployment |
| `observability_checks` | Observability Lane | Specify logs/metrics/traces/alerts to confirm mitigation and prevent recurrence |

### Profile System

Profiles determine which lanes are executed:

#### `lean` Profile
- root_cause
- fix_plan

#### `standard` Profile (default)
- root_cause
- fix_plan
- risk_review

#### `deep` Profile
- root_cause
- fix_plan
- risk_review
- validation_gates
- rollout_strategy
- observability_checks

### Automatic Profile Selection

The system automatically selects profiles based on signals:

| Condition | Profile | Reason |
|-----------|---------|--------|
| environment = prod | deep | prod-default |
| mode = fix AND incident/rollback/outage in text | deep | runtime-signals |
| syntaxerror/compilation/cannot find module | lean | fast-fail |
| Default | standard | default-standard |

### Environment Inference

Automatic environment detection from error text signals:

| Signal | Environment | Reason |
|--------|-------------|--------|
| production, outage, incident, sev0/sev1, pagerduty, on-call, customer impact, 5xx, SLO, rollback, degraded, latency | prod | runtime-signals |
| NODE_ENV/ENV/APP_ENV/etc = production | prod | environment-vars |
| KUBERNETES_SERVICE_HOST or AWS_LAMBDA_FUNCTION_NAME present | prod | runtime-platform |
| Default | dev | default-dev |

### Consensus Generation

After parallel lane execution:
1. Each lane produces independent output
2. Consensus prompt merges all lane outputs
3. Final consensus response generated
4. Fallback to lane summary if consensus fails

### Lane Execution

Lanes execute in parallel using `Promise.all()`:
- Each lane runs independently
- Failures are isolated (don't block other lanes)
- Failed lanes recorded with error messages
- Consensus generation handles missing lane outputs

### Comprehensive Filtering

Filter by any combination of:
- **Mode**: analyze or fix
- **Environment**: auto, dev, or prod
- **Profile**: auto, lean, standard, or deep
- **Provider**: LLM provider name
- **Model**: Model name

### History Management

- Stores up to 1,000 triage operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Triage Performance
```bash
# Get overall triage statistics
errpilot triage --section summary
```

### Analyze Lane Failure Rates
```bash
# View lane failure rates by provider
errpilot triage --section providers
```

### Debug Deep Profile Operations
```bash
# Filter to deep profile triage
errpilot triage --profile deep --section recent
```

### Track Production Triage
```bash
# View production environment triage
errpilot triage --environment prod --section summary
```

### Compare Mode Performance
```bash
# Compare analyze vs fix modes
errpilot triage --section modes
```

### Export for Analysis
```bash
# Export full triage data as JSON
errpilot triage --json > triage-metrics.json
```

## Recorded Metrics

Each triage operation records:

| Metric | Description |
|--------|-------------|
| `mode` | Operation mode: analyze, fix |
| `environment` | Environment: auto, dev, prod |
| `profile` | Profile: auto, lean, standard, deep |
| `provider` | LLM provider name |
| `model` | Model name |
| `laneCount` | Number of lanes executed |
| `failedLanes` | Number of lanes that failed |
| `latencyMs` | Total triage latency in milliseconds |
| `consensusChars` | Size of consensus output in characters |
| `laneNames` | Array of lane names executed |
| `status` | Operation status: ok, partial |

## Triage API

### `runMultiAgentTriage(options)`

Execute multi-agent triage with full control:

```javascript
const result = await runMultiAgentTriage({
  errorText: 'TypeError: Cannot read property...',
  detection: {
    language: 'javascript',
    framework: 'node',
  },
  context: 'Additional context about the error...',
  mode: 'fix',
  queryProvider: queryProviderFn,
  providerConfig: {
    provider: 'openai',
    model: 'gpt-4.1-mini',
  },
  triageEnvironment: 'auto',
  triageProfile: 'auto',
});
```

Returns:
- **lanes**: Object with lane name → output mapping
- **consensus**: Merged consensus response
- **stats**: Execution statistics including lane count, failures, environment, profile

### Lane Output Structure

```javascript
{
  lanes: {
    root_cause: 'Findings, Evidence, Actions...',
    fix_plan: 'Fix plan with steps...',
    risk_review: 'Risk assessment...',
    // ... other lanes
  },
  consensus: 'Merged consensus response...',
  stats: {
    laneCount: 6,
    failedLanes: 0,
    mode: 'fix',
    lanes: ['root_cause', 'fix_plan', ...],
    environment: 'prod',
    requestedEnvironment: 'auto',
    environmentReason: 'runtime-signals',
    profile: 'deep',
    requestedProfile: 'auto',
    profileReason: 'prod-default',
  }
}
```

## Storage

Triage history is stored in:
- **Default**: `~/.errpilot/triage-history.json`
- **Override**: Set `ERRPILOT_TRIAGE_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_TRIAGE_HISTORY_FILE` | Custom path for triage history file |

## Related Commands

- `errpilot triage` - Execute multi-agent triage
- `errpilot analyze` - Analyze errors
- `errpilot fix` - Apply fixes
