# `errpilot providers` — Manage Providers

**List, inspect, and diagnose provider connectivity.**

---

## Synopsis

```bash
errpilot providers [options]
errpilot providers doctor [options]
```

---

## Description

The `providers` command helps you:

- List all supported providers
- Check which providers have API keys configured
- Diagnose connectivity and model availability
- Export environment variable templates
- Inspect active provider fallback mode and manual fallback chain

---

## Subcommands

### `errpilot providers`

List all supported providers and their configuration status.

```bash
errpilot providers
```

**Options:**

| Option | Description |
|--------|-------------|
| `--provider <id>` | Show details for a specific provider |
| `--active` | Show only the active provider |
| `--json` | Output JSON |
| `--env` | Print export lines for API keys |
| `--missing` | Show only providers missing API keys |
| `--hint-only` | Output missing-key hints only (includes `baseUrl` and `host` in JSON/JSONL) |
| `--details` | Include all fields |
| `--perf` | Include provider performance metrics |

**Examples:**

```bash
# List all providers
errpilot providers

# Show only active provider
errpilot providers --active

# Show details for OpenAI
errpilot providers --provider openai --details

# Show providers missing keys
errpilot providers --missing

# Missing-key hints only (CI-friendly, includes baseUrl/host in JSON/JSONL)
errpilot providers --hint-only --missing

# JSONL output (streaming)
errpilot providers --jsonl

# JSONL missing-key hints
errpilot providers --hint-only --jsonl --missing

# Export API key templates
errpilot providers --env

# JSON output
errpilot providers --json

# Include performance metrics
errpilot providers --perf

# Include performance metrics
errpilot providers --perf
```

**Example Output:**

```
  🔌 Providers
  ────────────────────
  ollama (Ollama) — active, key set
  openai (OpenAI) — idle, key set
  xai (xAI (Grok)) — idle, key set
  anthropic (Anthropic) — idle, key missing
  google (Google) — idle, key missing
```

**JSON Example (providers list):**

```json
{
  "providers": [
    {
      "id": "ollama",
      "label": "Ollama",
      "active": true,
      "type": "ollama",
      "baseUrl": "http://localhost:11434",
      "fallbackAuto": true,
      "fallbackProviders": ["openai", "anthropic"]
    },
    {
      "id": "openai",
      "label": "OpenAI",
      "active": false,
      "type": "openai_compat",
      "baseUrl": "https://api.openai.com/v1"
    }
  ]
}
```
---

### `errpilot providers doctor`

Check provider connectivity and model availability.

```bash
errpilot providers doctor
```

**Options:**

| Option | Description |
|--------|-------------|
| `--provider <id>` | Check a specific provider |
| `--active` | Check only the active provider |
| `--model <name>` | Override model for checks |
| `--base-url <url>` | Override base URL/host for checks |
| `--timeout <ms>` | Request timeout in ms |
| `--auto` | Auto-detect common local provider hosts |
| `--probe` | Send test request to validate auth |
| `--latency` | Show latency timing in output |
| `--hint-only` | Print only actionable hints (CI-friendly, includes `baseUrl`/`host` in JSON/JSONL) |
| `--doctor-all` | Check all providers (alias) |
| `--all-models [limit]` | List available models |
| `--fix` | Print suggested config commands |
| `--json` | Output JSON |
| `--jsonl` | Output JSON Lines |

**Examples:**

```bash
# Check all providers
errpilot providers doctor

# Check only active provider
errpilot providers doctor --active

# Check specific provider with model
errpilot providers doctor --provider openai --model gpt-4.1-mini

# With custom timeout
errpilot providers doctor --timeout 8000

# Override base URL (useful for LM Studio or custom hosts)
errpilot providers doctor --provider lmstudio --base-url http://localhost:1234

# Probe auth + model
errpilot providers doctor --provider openai --probe

# List available models
errpilot providers doctor --all-models
errpilot providers doctor --all-models 100

# JSON output
errpilot providers doctor --json

# JSON hints
errpilot providers doctor --hint-only --json

# JSONL hints
errpilot providers doctor --hint-only --jsonl

# JSONL hints with auto-detect stream
errpilot providers doctor --hint-only --jsonl --auto

# Check all providers
errpilot providers doctor --doctor-all

# JSON with timing + hints
errpilot providers doctor --latency --json --hint-only
```

**Example Output:**

```
  🩺 Providers Doctor
  ───────────────────────
  ollama — ok, model: found
    baseUrl: http://localhost:11434
    model: qwen3.5:4b
  openai — ok, model: found, probe: ok
    baseUrl: https://api.openai.com/v1
    model: gpt-4.1-mini
  xai — ok, model: found, probe: ok
    baseUrl: https://api.x.ai/v1
    model: grok-4-1-fast-reasoning
  anthropic — fail, model: unknown
    info: API key missing
```

**JSON Example (providers doctor):**

```json
{
  "results": [
    {
      "id": "ollama",
      "ok": true,
      "model": "qwen3.5:4b",
      "baseUrl": "http://localhost:11434"
    },
    {
      "id": "openai",
      "ok": true,
      "model": "gpt-4.1-mini",
      "baseUrl": "https://api.openai.com/v1"
    },
    {
      "id": "xai",
      "ok": true,
      "model": "grok-4-1-fast-reasoning",
      "baseUrl": "https://api.x.ai/v1"
    }
  ]
}
```

**Model List Paging:**
- Use `--all-models <limit>` to paginate/limit the list (e.g., `--all-models 50` or `--all-models 200`).

**Hint Payload (JSON/JSONL) Example:**

The `--hint-only` modes emit a compact payload that is ideal for CI pipelines.  
Each record includes a provider id plus remediation hints, along with `baseUrl` / `host` for debugging.

```json
{
  "provider": "openai",
  "hints": [
    "API key missing",
    "export OPENAI_API_KEY=YOUR_KEY",
    "errpilot config set openaiKey YOUR_KEY"
  ],
  "base_url": "https://api.openai.com/v1",
  "host": "https://api.openai.com/v1"
}
```

For `--jsonl`, the same structure is emitted one JSON object per line.

**JSONL Example (single line):**

```json
{"provider":"openai","hints":["API key missing","export OPENAI_API_KEY=YOUR_KEY","errpilot config set openaiKey YOUR_KEY"],"base_url":"https://api.openai.com/v1","host":"https://api.openai.com/v1"}
```

**Auto-Detect JSONL Example (type: "auto"):**

```json
{"type":"auto","id":"ollama","url":"http://localhost:11434/api/tags","ok":true,"status":200}
```

Note: `type: "auto"` entries are emitted only when `--auto` is enabled.

**Field Notes:**
- `provider` and `hints` are always present.
- `base_url` / `host` are included for debugging and may be empty for local providers.
- Timing fields (e.g., `probe_latency_ms`) are included only when `--latency` is set.
- In `providers --json`, the active provider also includes `fallbackAuto` and `fallbackProviders`.

---

## Supported Providers

| Provider | ID | Type | Key Env |
|----------|----|------|---------|
| Ollama | `ollama` | Local | N/A |
| LM Studio | `lmstudio` | Local | N/A |
| OpenAI | `openai` | Cloud | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | Cloud | `ANTHROPIC_API_KEY` |
| Google (Gemini) | `google` | Cloud | `GOOGLE_API_KEY` |
| Mistral | `mistral` | Cloud | `MISTRAL_API_KEY` |
| Alibaba/Qwen | `alibaba` | Cloud | `DASHSCOPE_API_KEY` |
| Kimi (Moonshot) | `kimi` | Cloud | `MOONSHOT_API_KEY` |
| DeepSeek | `deepseek` | Cloud | `DEEPSEEK_API_KEY` |
| xAI (Grok) | `xai` | Cloud | `XAI_API_KEY` |
| Z.ai/GLM | `zai` | Cloud | `ZAI_API_KEY` |
| NVIDIA (NIM) | `nvidia` | Cloud | `NVIDIA_API_KEY` |
| Meta Llama API (official) | `meta-llama` | Cloud | `LLAMA_API_KEY` |
| Meta (via NIM) | `meta` | Cloud | `NVIDIA_API_KEY` |
| Nemotron (via NIM) | `nemotron` | Cloud | `NVIDIA_API_KEY` |
| OpenAI-Compatible | `openai-compatible` | Custom | `ERRPILOT_API_KEY` |
| Groq (LPU inference) | `groq` | Cloud | `GROQ_API_KEY` |
| Together AI | `together` | Cloud | `TOGETHER_API_KEY` |
| Fireworks AI | `fireworks` | Cloud | `FIREWORKS_API_KEY` |
| DeepInfra | `deepinfra` | Cloud | `DEEPINFRA_API_KEY` |
| OpenRouter | `openrouter` | Cloud | `OPENROUTER_API_KEY` |
| Cerebras | `cerebras` | Cloud | `CEREBRAS_API_KEY` |
| SambaNova | `sambanova` | Cloud | `SAMBANOVA_API_KEY` |
| Azure OpenAI | `azure` | Cloud | `AZURE_OPENAI_API_KEY` |
| Perplexity (Sonar) | `perplexity` | Cloud | `PERPLEXITY_API_KEY` |
| AI21 Labs (Jamba) | `ai21` | Cloud | `AI21_API_KEY` |
| Cohere | `cohere` | Cloud | `COHERE_API_KEY` |
| Hugging Face Inference | `huggingface` | Cloud | `HF_TOKEN` |
| AWS Bedrock (OpenAI-compatible) | `bedrock` | Cloud | `AWS_BEARER_TOKEN_BEDROCK` |
| Chutes.ai | `chutes` | Cloud | `CHUTES_API_KEY` |

MiniMax (`minimax`) is currently available in the Python CLI only.

---

## Examples

### Check Provider Status

```bash
# List all providers
errpilot providers

# With full details
errpilot providers --details
```

### Diagnose Connectivity

```bash
# Full diagnostic
errpilot providers doctor

# Check specific provider
errpilot providers doctor --provider openai

# With model check
errpilot providers doctor --provider openai --model gpt-4.1-mini
```

### List Available Models

```bash
# List models (limited to 50)
errpilot providers doctor --all-models

# List more models
errpilot providers doctor --all-models 200
```

### Export API Key Templates

```bash
# Get export templates
errpilot providers --env

# Output:
# export OPENAI_API_KEY=
# export ANTHROPIC_API_KEY=
# export GOOGLE_API_KEY=
```

### JSON Output for Scripting

```bash
errpilot providers --json
errpilot providers doctor --json
```

---

## Provider Types

### Local Providers

**Ollama** runs locally on your machine:

- No API key required
- Fast for development
- Privacy-friendly

```bash
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b
```

### Cloud Providers

Cloud providers require an API key:

- OpenAI, Anthropic, Google, etc.
- Set key via config or environment variable

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-...
```

### OpenAI-Compatible

Custom endpoints that support OpenAI's API format:

```bash
errpilot config set provider openai-compatible
errpilot config set openaiCompatibleKey your-key
errpilot config set openaiCompatibleModel your-model
```

---

## Tips

### Quick Health Check

```bash
errpilot providers doctor --active
```

### Check Before Running

Run doctor before using ErrPilot:

```bash
errpilot providers doctor && errpilot "test error"
```

### Missing API Keys

```bash
# See which keys are missing
errpilot providers --missing

# Get export templates
errpilot providers --env
```

### CI Setup

In CI, use environment variables:

```yaml
env:
  OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

Then verify:

```bash
errpilot providers doctor --active
```

---

## Troubleshooting

### Ollama Not Found

```bash
# Ensure Ollama is running
ollama serve

# Check connectivity
errpilot providers doctor --provider ollama
```

### API Key Missing

```bash
# Set via config
errpilot config set openaiKey sk-...

# Or via environment
export OPENAI_API_KEY=sk-...
```

### Model Not Available

```bash
# List available models
errpilot providers doctor --all-models

# Set correct model
errpilot config set openaiModel gpt-4.1-mini
```

### Probe Failed

```bash
# Check API key is valid
errpilot providers doctor --provider openai --probe

# Verify model name
errpilot providers doctor --provider openai --model gpt-4.1-mini
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot config`](config.md) | Manage configuration |
| [`errpilot diagnose`](diagnose.md) | Run diagnostics |
| [Configuration Guide](../configuration.md) | Full configuration reference |

---

## Next Steps

- [Provider Setup Guide](../guides/provider-setup.md) — Detailed setup for all providers
- [Configuration Guide](../configuration.md) — Complete configuration reference
- [Diagnose Command](diagnose.md) — Run full diagnostics

---

<div align="center">

**Provider ready?** [Get started analyzing errors](../getting-started.md) 🚀

</div>
