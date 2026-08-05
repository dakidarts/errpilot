# `errpilot eval` — Regression Benchmark

**Run regression benchmarks against a golden corpus to evaluate fix quality.**

---

## Synopsis

```bash
errpilot eval run fixtures/eval/corpus.json --mode analyze
errpilot eval run fixtures/eval/corpus.json --mode fix --variant fast=openai:gpt-4.1-mini
errpilot eval report --last
```

---

## Description

The `eval` command runs systematic evaluation of ErrPilot's analysis and fix capabilities:

- **Golden corpus testing** — Compare outputs against expected results
- **Multi-variant benchmarking** — Test different providers/models
- **Score calculation** — Quantitative quality metrics
- **Regression detection** — Catch quality degradation

Use `eval` to:
- Validate provider/model configurations
- Compare fix quality across variants
- Track quality over time
- Tune prompt templates

---

## Subcommands

### `errpilot eval run`

Run the regression benchmark against a golden corpus.

```bash
# Run analyze mode
errpilot eval run fixtures/eval/corpus.json --mode analyze

# Run fix mode
errpilot eval run fixtures/eval/corpus.json --mode fix

# Compare multiple variants
errpilot eval run fixtures/eval/corpus.json --mode fix \
  --variant fast=openai:gpt-4.1-mini \
  --variant quality=anthropic:claude-sonnet-4-20250514 \
  --variant local=ollama:qwen3.5:4b
```

---

### `errpilot eval report`

Show evaluation reports from previous runs.

```bash
# Show last report
errpilot eval report --last

# Show report by timestamp
errpilot eval report --timestamp 2025-03-19T10:30:00

# Show all reports
errpilot eval report --list
```

---

## Options

### Run Options

| Option | Description | Default |
|--------|-------------|---------|
| `--mode <mode>` | Evaluation mode (`analyze` or `fix`) | `analyze` |
| `--variant <name=provider:model...>` | Test variant configuration, repeatable | Default only |
| `--provider <provider>` | Single provider override | — |
| `--model <model>` | Single model override | — |
| `--profile <profile>` | Eval profile: quick, standard, exhaustive | — |
| `--env <env>` | Eval environment: auto, dev, prod | — |
| `--out <file>` | Write results to file | stdout |
| `--no-persist` | Do not persist report | Persisted |
| `--json` | Output structured JSON | Disabled |

### Report Options

| Option | Description | Default |
|--------|-------------|---------|
| `--last` | Show most recent report | — |
| `--timestamp <ts>` | Show report by timestamp | — |
| `--list` | List all reports | — |
| `--limit <n>` | Max reports for `--list` | — |
| `--json` | Output structured JSON | Disabled |

---

## Corpus Format

The corpus is a JSON array of test cases:

```json
[
  {
    "id": "case-1",
    "error": "TypeError: x is undefined",
    "expectContains": ["undefined", "null check", "guard clause"]
  },
  {
    "id": "case-2",
    "error": "ReferenceError: Cannot access 'x' before initialization",
    "expectContains": ["hoisting", "temporal dead zone", "let/const"]
  },
  {
    "id": "case-3",
    "error": "SyntaxError: Unexpected token",
    "expectContains": ["syntax", "parse error", "missing bracket"]
  }
]
```

### Case Fields

| Field | Description | Required |
|-------|-------------|----------|
| `id` | Unique case identifier | Yes |
| `error` | Error message to analyze | Yes |
| `input` | Alternative to `error` | No |
| `expectContains` | Expected tokens in output | No |
| `expectNotContains` | Tokens that should not appear | No |
| `language` | Language hint | No |
| `context` | Additional context files | No |
| `metadata` | Case metadata | No |

---

## How Evaluation Works

### Evaluation Flow

```
┌─────────────────────────────────────────────────────────┐
│  Load Corpus                                            │
│  1. Read JSON corpus file                               │
│  2. Validate case format                                │
│  3. Prepare test variants                               │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Run Cases                                              │
│  For each case and variant:                             │
│  1. Run analyzeErrorDetailed or analyzeFixDetailed      │
│  2. Capture raw output                                  │
│  3. Score against expectContains                        │
│  4. Record score and hits                               │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Calculate Scores                                       │
│  1. Mean score per variant                              │
│  2. Sort variants by score                              │
│  3. Identify winner                                     │
│  4. Generate report                                     │
└─────────────────────────────────────────────────────────┘
```

### Scoring Algorithm

For each case:

```
score = matched_tokens / expected_tokens

where:
  matched_tokens = count of expectContains tokens found in output
  expected_tokens = length of expectContains array
```

For each variant:

```
mean_score = sum(case_scores) / num_cases
```

---

## Examples

### Basic Analyze Evaluation

```bash
# Run analyze mode on corpus
errpilot eval run fixtures/eval/corpus.json --mode analyze

# Output:
# Eval Mode: analyze
# Corpus Size: 25
# 
# Variant: default
# Mean Score: 0.847
# 
# Top cases:
# - case-1: 1.00 (all expected tokens found)
# - case-2: 0.67 (2/3 tokens found)
# - case-3: 0.80 (4/5 tokens found)
```

---

### Fix Mode Evaluation

```bash
# Run fix mode
errpilot eval run fixtures/eval/corpus.json --mode fix

# Output includes:
# - Fix generation quality
# - Diff presence and validity
# - Expected fix patterns
```

---

### Multi-Variant Comparison

```bash
# Compare multiple providers
errpilot eval run fixtures/eval/corpus.json --mode fix \
  --variant gpt4=openai:gpt-4.1-mini \
  --variant claude=anthropic:claude-sonnet-4-20250514 \
  --variant gemini=google:gemini-2.5-flash \
  --variant local=ollama:qwen3.5:4b

# Output:
# Eval Mode: fix
# Corpus Size: 25
# 
# Variants (sorted by score):
# 1. claude -> 0.892
# 2. gpt4 -> 0.867
# 3. gemini -> 0.823
# 4. local -> 0.756
# 
# Winner: claude (0.892)
```

---

### With JSON Output

```bash
# Run with JSON output for CI integration
errpilot eval run fixtures/eval/corpus.json --mode analyze --json > eval-results.json

# Process results
jq '.variants[0].score' eval-results.json
```

---

### CI Regression Check

```bash
# Run in CI with quality gate
errpilot eval run fixtures/eval/corpus.json --mode analyze --json | \
  jq -e '.winner.score >= 0.8' || exit 1
```

---

## Example Output

### Text Output

```
  📊 ErrPilot Evaluation
  ─────────────────────────────────────
  Mode: analyze
  Corpus Size: 25 cases
  Variants: 3
  
  Running cases...
  [████████████████████] 25/25 (100%)
  
  Results:
  ─────────────────────────────────────
  
  1. quality (anthropic:claude-sonnet-4-20250514)
     Mean Score: 0.892
     Cases: 25
     Best: case-1, case-5, case-12 (1.00)
     Worst: case-8 (0.33)
  
  2. fast (openai:gpt-4.1-mini)
     Mean Score: 0.867
     Cases: 25
     Best: case-1, case-3 (1.00)
     Worst: case-15 (0.40)
  
  3. local (ollama:qwen3.5:4b)
     Mean Score: 0.756
     Cases: 25
     Best: case-1 (1.00)
     Worst: case-22 (0.17)
  
  🏆 Winner: quality (0.892)
  
  Report saved to: .errpilot/eval-reports/2025-03-19T10-30-00.json
```

---

### JSON Output

```json
{
  "mode": "analyze",
  "corpusSize": 25,
  "variants": [
    {
      "name": "quality",
      "provider": "anthropic",
      "model": "claude-sonnet-4-20250514",
      "score": 0.892,
      "runs": [
        {
          "id": "case-1",
          "score": 1.00,
          "expected": ["undefined", "null check"],
          "hits": ["undefined", "null check"]
        },
        {
          "id": "case-2",
          "score": 0.67,
          "expected": ["hoisting", "TDZ", "let/const"],
          "hits": ["hoisting", "TDZ"]
        }
      ]
    }
  ],
  "winner": {
    "name": "quality",
    "score": 0.892
  },
  "timestamp": "2025-03-19T10:30:00.000Z"
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Evaluation completed successfully |
| `1` | Evaluation failed or corpus invalid |
| `2` | Quality gate not met (CI mode) |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `evalOutputDir` | Directory for eval reports | `.errpilot/eval-reports/` |
| `evalDefaultMode` | Default evaluation mode | `analyze` |
| `evalTimeoutMs` | Default per-case timeout | `30000` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_EVAL_OUTPUT_DIR` | Custom output directory |
| `ERRPILOT_EVAL_TIMEOUT` | Default timeout in ms |

---

## Best Practices

### Corpus Design

**Good test cases:**
- Cover common error patterns
- Have clear expected tokens
- Span multiple languages
- Include edge cases

**Example corpus structure:**
```json
[
  {
    "id": "js-typeerror-1",
    "error": "TypeError: Cannot read property 'x' of undefined",
    "expectContains": ["undefined", "null check", "guard"],
    "language": "javascript"
  },
  {
    "id": "py-attributeerror-1",
    "error": "AttributeError: 'NoneType' object has no attribute 'x'",
    "expectContains": ["None", "null", "check"],
    "language": "python"
  }
]
```

---

### Variant Selection

**Test variants for:**
- **Speed** — Fast models for quick iterations
- **Quality** — Best models for production
- **Cost** — Budget-friendly options
- **Local** — Privacy-focused local models

**Example variants:**
```bash
--variant fast=openai:gpt-4.1-mini
--variant quality=anthropic:claude-opus-4-1-20250805
--variant cost=deepseek:deepseek-chat
--variant local=ollama:qwen3.5:4b
```

---

### Quality Gates

**CI quality thresholds:**
```bash
# Require minimum score
errpilot eval run corpus.json --json | \
  jq -e '.winner.score >= 0.8' || exit 1

# Require improvement over baseline
CURRENT=$(errpilot eval run corpus.json --json | jq '.winner.score')
BASELINE=$(cat .errpilot/baseline-score.json | jq '.score')
[ $(echo "$CURRENT >= $BASELINE" | bc) -eq 1 ] || exit 1
```

---

## Integration Patterns

### CI Quality Gate

```yaml
# .github/workflows/eval-quality.yml
jobs:
  eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Evaluation
        run: |
          npm install -g errpilot
          errpilot eval run fixtures/eval/corpus.json \
            --mode analyze \
            --variant ci=openai:gpt-4.1-mini \
            --json > eval-results.json
      
      - name: Check Quality Gate
        run: |
          SCORE=$(jq '.winner.score' eval-results.json)
          echo "Quality score: $SCORE"
          [ $(echo "$SCORE >= 0.8" | bc) -eq 1 ]
      
      - name: Upload Results
        uses: actions/upload-artifact@v4
        with:
          name: eval-results
          path: eval-results.json
```

---

### Baseline Tracking

```bash
#!/bin/bash
# scripts/update-baseline.sh

# Run evaluation
errpilot eval run fixtures/eval/corpus.json \
  --mode analyze \
  --json > latest-results.json

# Extract winner score
SCORE=$(jq '.winner.score' latest-results.json)

# Update baseline
echo "{\"score\": $SCORE, \"date\": \"$(date -Iseconds)\"}" > .errpilot/baseline-score.json

echo "Baseline updated: $SCORE"
```

---

### Regression Detection

```bash
#!/bin/bash
# scripts/check-regression.sh

# Get current score
CURRENT=$(errpilot eval run fixtures/eval/corpus.json --json | jq '.winner.score')

# Get baseline
BASELINE=$(jq '.score' .errpilot/baseline-score.json)

# Check for regression
REGRESSION=$(echo "$CURRENT < $BASELINE - 0.05" | bc)

if [ "$REGRESSION" -eq 1 ]; then
  echo "⚠️  Quality regression detected!"
  echo "Current: $CURRENT, Baseline: $BASELINE"
  exit 1
fi

echo "✓ Quality check passed"
```

---

## Troubleshooting

### Corpus Validation Failed

**Problem:** "Invalid corpus format"

**Solutions:**
1. Validate JSON syntax: `jq . corpus.json`
2. Ensure corpus is an array
3. Check required fields (`id`, `error`/`input`)

---

### Low Scores

**Problem:** All variants score below expected.

**Solutions:**
1. Review `expectContains` tokens — may be too specific
2. Check error messages are clear
3. Try stronger models
4. Add context to cases

---

### Timeout Errors

**Problem:** Cases timeout during evaluation.

**Solutions:**
1. Increase timeout: `--timeout 60000`
2. Reduce concurrency: `--concurrency 1`
3. Check provider connectivity

---

### Variant Not Found

**Problem:** Unknown provider/model in variant.

**Solutions:**
1. Check provider spelling
2. Verify model exists for provider
3. Use `errpilot providers doctor --all-models` to list

---

## VS Code Extension

### Commands

- **ErrPilot: Run Eval Bench** — Run evaluation from corpus file with mode/profile/environment and optional variants
- **ErrPilot: Show Eval Report** — Load latest or pick a persisted eval report and render it in Diagnostics

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Run Eval Bench**
3. **Select corpus JSON file**
4. **Choose mode/profile/environment** and optional variants
5. **View results in Diagnostics** (includes report path and per-variant pass rate)
6. **Run: ErrPilot: Show Eval Report** to reload latest/picked persisted report

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot heal`](heal.md) | Self-healing with validation |
| [`errpilot fix`](fix.md) | Generate fixes |
| [`errpilot providers`](providers.md) | List and test providers |

---

## Resources

- [Sample Corpus](https://github.com/dakidarts/errpilot/tree/main/fixtures/eval)
- [Evaluation Best Practices](../guides/eval-best-practices.md)
- [CI Integration Guide](../guides/ci-integration.md)

---

<div align="center">

**Ready to measure quality?** [Create your first corpus](#corpus-format) 🚀

</div>
