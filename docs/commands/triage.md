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

The `triage` command provides comprehensive visibility into multi-agent triage operations. It tracks the execution of parallel specialist agents (lanes) that analyze different aspects of incidents, consensus generation, and overall triage performance across providers, models, environments, and profiles.

## Key Options

- `--section <all|summary|providers|modes|profiles|environments|recent|top>` - Specify which observability section to display
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--mode <analyze|fix>` - Filter by operation mode
- `--profile <auto|lean|standard|deep>` - Filter by triage profile
- `--environment <auto|dev|prod>` - Filter by environment
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all triage observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate triage statistics including:
- **total**: Total triage operations recorded
- **withFailures**: Operations with at least one failed lane
- **laneCount**: Total lanes executed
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
- Total triage operations per provider
- Total lanes executed
- Failed lanes count
- Lane failure rate

### `modes`
Breakdown by operation mode:
- **analyze**: Diagnostic and root cause analysis mode
- **fix**: Fix generation and implementation mode

### `profiles`
Breakdown by triage profile:
- **auto**: Automatic profile selection based on context
- **lean**: Minimal lanes for fast analysis
- **standard**: Balanced lanes for typical incidents
- **deep**: Comprehensive lanes for complex incidents

### `environments`
Breakdown by environment:
- **auto**: Automatic environment detection
- **dev**: Development environment
- **prod**: Production environment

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
Shows the top modes, profiles, and providers ranked by total operations.

## Features

### Multi-Agent Lane Architecture

The triage system uses specialist agents (lanes) that run in parallel:

| Lane | Description | Prompt Focus |
|------|-------------|--------------|
| `root_cause` | Root Cause Analysis | Identify likely root causes, evidence, and reproduction checks |
| `fix_plan` | Fix Plan | Propose minimal-risk fix with ordered steps |
| `risk_review` | Risk Assessment | Assess regression/security risk and safeguards |
| `validation_gates` | Validation Gates | Define concrete validation checks (syntax/lint/tests) |
| `rollout_strategy` | Rollout Strategy | Staged rollout, rollback triggers, handoff notes |
| `observability_checks` | Observability | Specify logs/metrics/traces/alerts |

### Profile-Based Lane Selection

Different profiles activate different lane combinations:

#### Lean Profile
- `root_cause`
- `fix_plan`

Fast analysis for simple incidents or clear error types.

#### Standard Profile
- `root_cause`
- `fix_plan`
- `risk_review`

Balanced analysis for typical incidents.

#### Deep Profile
- `root_cause`
- `fix_plan`
- `risk_review`
- `validation_gates`
- `rollout_strategy` (prod + fix mode)
- `observability_checks`

Comprehensive analysis for complex or production incidents.

### Automatic Profile Inference

The system automatically selects profiles based on context:

| Condition | Profile | Reason |
|-----------|---------|--------|
| Explicit profile | As specified | User configuration |
| Production environment | deep | Production requires thoroughness |
| Fix mode + incident signals | deep | Critical incidents need depth |
| Syntax/compilation errors | lean | Fast-fail for clear errors |
| Default | standard | Balanced approach |

### Automatic Environment Inference

Intelligent environment detection from error signals:

| Signal | Environment | Reason |
|--------|-------------|---------|
| Explicit env | As specified | User configuration |
| Production keywords | prod | outage, incident, sev0-2, customer impact, 5xx, rollback |
| Production env vars | prod | NODE_ENV=production, etc. |
| Kubernetes/AWS Lambda | prod | Runtime platform detection |
| Default | dev | Safe default |

### Consensus Generation

After all lanes complete:
1. **Lane Outputs**: Each lane produces independent analysis
2. **Consensus Prompt**: Merges all lane outputs into unified report
3. **Fallback**: If consensus fails, summarizes lane outputs

### Lane Execution

Lanes execute in parallel using `Promise.all`:
- **Timeout**: Handled by provider timeout configuration
- **Failure Isolation**: Individual lane failures don't block others
- **Error Recording**: Failed lanes recorded with error messages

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

### Analyze Provider Reliability
```bash
# View lane failure rates by provider
errpilot triage --section providers
```

### Debug Profile Behavior
```bash
# Filter to deep profile operations
errpilot triage --profile deep --section recent
```

### Track Production Incidents
```bash
# View production triage operations
errpilot triage --environment prod
```

### Compare Analyze vs Fix Modes
```bash
# See breakdown by mode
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
| `status` | Overall status: ok, partial |

## Triage API

### `runMultiAgentTriage(options)`

Execute multi-agent triage:

```javascript
const result = await runMultiAgentTriage({
  errorText: 'TypeError: Cannot read property "foo" of undefined',
  detection: { language: 'javascript', framework: 'node' },
  context: 'Additional context about the incident',
  mode: 'fix',
  queryProvider: queryProviderFn,
  providerConfig: { provider: 'openai', model: 'gpt-4.1-mini' },
  triageEnvironment: 'auto',
  triageProfile: 'auto',
});
```

Returns:
- **lanes**: Object with lane name → output mapping
- **consensus**: Merged consensus report
- **stats**: Execution statistics

### `inferTriageEnvironment(options)`

Infer environment from context:

```javascript
const env = inferTriageEnvironment({
  requestedEnvironment: 'auto',
  errorText: 'Production outage: 5xx errors on /api/users',
});
// Returns: { requested: 'auto', resolved: 'prod', reason: 'runtime-signals' }
```

### `inferTriageProfile(options)`

Infer profile from context:

```javascript
const profile = inferTriageProfile({
  requestedProfile: 'auto',
  mode: 'fix',
  environment: 'prod',
  errorText: 'SyntaxError: Unexpected token',
});
// Returns: { requested: 'auto', resolved: 'standard', reason: 'default-standard' }
```

## Lane Prompt Structure

Each lane receives a specialized prompt:

```
Lane: {Lane Title} ({lane_name})
{Lane-specific prompt}
Profile: {profile}
Environment: {environment}
{Mode hint}
{Environment hint}
Language: {language}
Framework: {framework}

Error log:
{error_text}

{Additional context}

Return sections: Findings, Evidence, Actions.
```

## Consensus Prompt Structure

The consensus prompt merges all lane outputs:

```
You merge multiple expert lanes into a single consensus report.
{Mode-specific instruction}
Environment: {environment}
Profile: {profile}

Error log:
{error_text}

Lane outputs:
{Lane 1 Title}:
{output}

{Lane 2 Title}:
{output}

...

Include: consensus, rationale, and confidence notes.
```

## Storage

Triage observability data is stored in:
- **Default**: `~/.errpilot/triage-history.json`
- **Override**: Set `ERRPILOT_TRIAGE_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_TRIAGE_HISTORY_FILE` | Custom path for triage history file |

## Related Commands

- `errpilot triage` - Execute multi-agent triage (if available as command)
- `errpilot incident` - Process incidents that may trigger triage
