# Provider Setup Guide

**Detailed setup instructions for all supported providers.**

---

## Table of Contents

- [Quick Start](#quick-start)
- [Local Providers](#local-providers)
- [Cloud Providers](#cloud-providers)
- [OpenAI-Compatible](#openai-compatible)
- [Provider Comparison](#provider-comparison)
- [Troubleshooting](#troubleshooting)

---

## Quick Start

### 1. Choose a Provider

- **Local (Free, Private)**: Ollama or LM Studio
- **Cloud (Best Quality)**: OpenAI, Anthropic, Google
- **Cost-Effective Cloud**: DeepSeek, Z.ai

### 2. Configure

```bash
# Set provider
errpilot config set provider <provider-id>

# Set API key (if required)
errpilot config set <provider>Key your-api-key

# Set model
errpilot config set <provider>Model model-name
```

The Node CLI uses camelCase provider settings. The Python CLI uses snake_case equivalents, such as `openai_key` and `cohere_model`; MiniMax is available in the Python CLI only. AWS Bedrock requires a region-specific endpoint supplied with `--base-url`:

```bash
export AWS_BEARER_TOKEN_BEDROCK=your-bedrock-api-key
errpilot --provider bedrock --base-url https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1 --model <model-id> "your error"
```

Bedrock Runtime does not provide the OpenAI-compatible `/models` route, so select a model ID manually and use `errpilot providers doctor --provider bedrock --base-url <endpoint> --model <model-id> --probe` to check connectivity. The Bedrock Mantle endpoint supports model listing. See [Amazon Bedrock endpoint and model-listing behavior](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-responses-api.html).

Optional: configure a fallback chain so ErrPilot can fail over automatically:

```bash
errpilot config set providerFallbacks openai,anthropic,google
errpilot config set providerAutoFallback true
```

### 3. Verify

```bash
errpilot providers doctor
errpilot "test error"
```

---

## Local Providers

### Ollama

Ollama runs locally on your machine — free and private.

**Installation:**

1. Install from [ollama.ai](https://ollama.ai)
2. Pull a model: `ollama pull qwen3.5:4b`

**Configuration:**

```bash
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b
```

**Recommended Models:**

| Model | Size | Quality | Speed |
|-------|------|---------|-------|
| `qwen3.5:4b` | 4B | Good | Fastest |
| `llama3.3:70b` | 70B | Best | Fast |
| `mistral-small3.1:22b` | 22B | Best | Fast |
| `codellama:7b` | 7B | Good for code | Fastest |
| `deepseek-r1:8b` | 8B | Good (Reasoning) | Fast |

**Notes:**
- `qwen3.5:4b` — Best small model for local use (recommended default)
- `llama3.3:70b` — Best quality if you have the resources
- `mistral-small3.1:22b` — Great balance of quality/speed
- `deepseek-r1:8b` — Best for reasoning tasks locally

**Verify:**

```bash
errpilot providers doctor --provider ollama
errpilot "TypeError: x is not a function"
```

**Troubleshooting:**

```bash
# Start Ollama
ollama serve

# List models
ollama list

# Pull a model
ollama pull qwen3.5:4b
```

---

### LM Studio

LM Studio runs locally and exposes a simple API endpoint.

**Configuration:**

```bash
errpilot config set provider lmstudio
errpilot config set lmstudioHost http://localhost:1234
errpilot config set lmstudioModel llama-3.1-8b-instruct
```

**Verify:**

```bash
errpilot providers doctor --provider lmstudio
```

---

## Cloud Providers

### OpenAI

Best overall quality for error analysis.

**Get API Key:**

1. Sign up at [platform.openai.com](https://platform.openai.com)
2. Create API key in dashboard

**Configuration:**

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-proj-xxxxxxxxxxxx
errpilot config set openaiModel gpt-4.1-mini
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gpt-5.4` | Best+ | Medium | High |
| `gpt-5-mini` | Best | Fast | Low |
| `gpt-4.1` | Best | Medium | Medium |
| `gpt-4.1-mini` | Good | Fast | Low |
| `gpt-4.1-nano` | Good | Fastest | Lowest |

**Notes:**
- `gpt-5.4` — Best for complex coding and reasoning tasks
- `gpt-5-mini` — Best price/performance for general use
- `gpt-4.1-mini` — Best value for low-latency workloads (recommended default)
- `gpt-4.1-nano` — Fastest/cheapest for simple tasks
- GPT-4o series retired Feb 2026

**Environment Variable:**

```bash
export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx
errpilot "error"
```

---

### xAI (Grok)

Great for fast, direct troubleshooting with Grok.

**Get API Key:**

1. Sign up at [console.x.ai](https://console.x.ai)
2. Create API key

**Configuration:**

```bash
errpilot config set provider xai
errpilot config set xaiKey xai-xxxxxxxxxxxx
errpilot config set xaiModel grok-4-1-fast-reasoning
```

**Recommended Models (Current):**

| Model | Notes |
|-------|-------|
| `grok-4.20-beta-0309-reasoning` | Latest flagship reasoning model, 2M context |
| `grok-4.20-beta-0309-non-reasoning` | Latency‑focused variant, 2M context |
| `grok-4-1-fast-reasoning` | Cost‑efficient reasoning, 2M context |
| `grok-4-1-fast-non-reasoning` | Cost‑efficient non‑reasoning, 2M context |
| `grok-4-fast-reasoning` | Cost‑efficient reasoning, 2M context |
| `grok-4-fast-non-reasoning` | Cost‑efficient non‑reasoning, 2M context |
| `grok-code-fast-1` | Code‑optimized, 256K context |
| `grok-4` | Highest quality, 256K context |

**Legacy Models (Still Supported):**

| Model | Notes |
|-------|-------|
| `grok-3` | Flagship Grok 3 |
| `grok-3-mini` | Smaller Grok 3 |
| `grok-2-1212` | Grok 2 (text) |

**Environment Variable:**

```bash
export XAI_API_KEY=xai-xxxxxxxxxxxx
```

---

### Anthropic (Claude)

Excellent for detailed explanations.

**Get API Key:**

1. Sign up at [console.anthropic.com](https://console.anthropic.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider anthropic
errpilot config set anthropicKey sk-ant-xxxxxxxxxxxx
errpilot config set anthropicModel claude-sonnet-4-20250514
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `claude-opus-4-1-20250805` | Best+ | Slow | High |
| `claude-opus-4-20250514` | Best+ | Slow | High |
| `claude-sonnet-4-20250514` | Best | Fast | Medium |
| `claude-3-7-sonnet-20250219` | Best | Medium | Medium |
| `claude-3-5-haiku-20241022` | Good | Fastest | Low |

**Notes:**
- `claude-sonnet-4-20250514` — Best balance of speed/intelligence (recommended default)
- `claude-3-5-haiku-20241022` — Fastest, most cost-efficient for simple tasks
- `claude-opus-4-1-20250805` — Best for complex reasoning and code

**Environment Variable:**

```bash
export ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxx
```

---

### Google (Gemini)

Good balance of quality and cost.

**Get API Key:**

1. Sign up at [aistudio.google.com](https://aistudio.google.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider google
errpilot config set googleKey xxxxxxxxxxxx
errpilot config set googleModel gemini-2.5-flash
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gemini-2.5-flash` | Best | Fast | Low |
| `gemini-2.5-pro` | Best+ | Medium | Medium |
| `gemini-2.5-flash-lite` | Good | Fastest | Lowest |
| `gemini-3.1-pro-preview` | Best++ | Medium | High (Preview) |
| `gemini-3-flash` | Best | Fast | Low (Preview) |

**Notes:**
- `gemini-2.5-flash` — Best price/performance (recommended default)
- `gemini-2.5-pro` — Complex reasoning and coding tasks
- `gemini-2.5-flash-lite` — Fastest, most cost-effective
- Gemini 2.0 series deprecated

**Environment Variable:**

```bash
export GOOGLE_API_KEY=xxxxxxxxxxxx
```

---

### Mistral

European provider with good models.

**Get API Key:**

1. Sign up at [console.mistral.ai](https://console.mistral.ai)
2. Create API key

**Configuration:**

```bash
errpilot config set provider mistral
errpilot config set mistralKey xxxxxxxxxxxx
errpilot config set mistralModel mistral-large-2512
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `mistral-large-2512` | Best | Medium | Medium |
| `mistral-medium-2508` | Best | Medium | Medium |
| `mistral-small-2506` | Good | Fast | Low |
| `ministral-14b-2512` | Good | Fast | Low |
| `ministral-8b-2512` | Good | Fastest | Lowest |
| `ministral-3b-2512` | Good | Fastest | Lowest |

**Notes:**
- `mistral-large-2512` — Best general purpose model (recommended default)
- `mistral-medium-2508` — Strong balance for general tasks
- `mistral-small-2506` — Cost‑efficient for production
- `ministral-8b-2512` — Fast, efficient for edge deployment

---

### Alibaba (Qwen/DashScope)

Access to Qwen models via API.

**Get API Key:**

1. Sign up at DashScope
2. Create API key

**Configuration:**

```bash
errpilot config set provider alibaba
errpilot config set alibabaKey xxxxxxxxxxxx
errpilot config set alibabaModel qwen3.5-plus
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `qwen3-max` | Best+ | Medium | High |
| `qwen3.5-plus` | Best | Fast | Medium |
| `qwen3.5-flash` | Good | Fastest | Low |
| `qwen-turbo` | Good | Fastest | Low |
| `qwen3-coder-plus` | Best (Code) | Fast | Medium |
| `qwen3-coder-flash` | Good (Code) | Fastest | Low |

**Notes:**
- `qwen3.5-plus` — Best balance (recommended default)
- `qwen3-max` — Highest quality for complex tasks
- `qwen3.5-flash` — Fast, cost‑effective
- `qwen3-coder-plus` — Best for code‑heavy workflows

---

### Kimi (Moonshot)

Fast, long‑context models with OpenAI‑compatible API.

**Get API Key:**

1. Sign up at [platform.moonshot.cn](https://platform.moonshot.cn)
2. Create API key

**Configuration:**

```bash
errpilot config set provider kimi
errpilot config set kimiKey xxxxxxxxxxxx
errpilot config set kimiModel kimi-latest
```

**Recommended Models (Current):**

| Model | Notes |
|-------|-------|
| `kimi-latest` | General default for most tasks |
| `kimi-thinking-preview` | Long‑reasoning / chain‑of‑thought |
| `kimi-k2-0905-preview` | Kimi K2 preview, strong reasoning + tools |
| `kimi-k2-turbo-preview` | Lower latency K2 preview |
| `moonshot-v1-128k` | Long‑context workloads |

**Legacy Models (Still Supported):**

| Model | Notes |
|-------|-------|
| `moonshot-v1-32k` | Stable mid‑context |
| `moonshot-v1-8k` | Smallest context |

**Environment Variable:**

```bash
export MOONSHOT_API_KEY=xxxxxxxxxxxx
```

---

### DeepSeek

Cost-effective Chinese provider.

**Get API Key:**

1. Sign up at [platform.deepseek.com](https://platform.deepseek.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider deepseek
errpilot config set deepseekKey xxxxxxxxxxxx
errpilot config set deepseekModel deepseek-chat
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `deepseek-chat` | Best | Fast | Low |
| `deepseek-reasoner` | Best+ (Reasoning) | Medium | Low |

**Notes:**
- `deepseek-chat` — Best balance for general use (recommended default)
- `deepseek-reasoner` — Reasoning-optimized for complex tasks

---

### Z.ai (GLM)

Chinese provider with GLM models.

**Get API Key:**

1. Sign up at Z.ai
2. Create API key

**Configuration:**

```bash
errpilot config set provider zai
errpilot config set zaiKey xxxxxxxxxxxx
errpilot config set zaiModel glm-4.7
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `glm-5` | Best+ | Medium | High |
| `glm-4.7` | Best | Fast | Medium |
| `glm-4.6` | Good | Fast | Low |
| `glm-4.5-air` | Good | Fastest | Low |

**Notes:**
- `glm-4.7` — Best balance with reasoning/coding/agent capabilities (recommended default)
- `glm-4.6` — Cost‑efficient for general use
- `glm-4.5-air` — Faster, more cost-efficient variant
- `glm-5` — Latest flagship with enhanced agentic capabilities

---

### Meta Llama API (official)

**Get API Key:**

1. Sign up for Meta's Llama API access
2. Create a `LLAMA_API_KEY`

**Configuration:**

```bash
errpilot config set provider meta-llama
errpilot config set llamaKey xxxxxxxxxxxx
errpilot config set llamaModel llama-4-scout-17b-16e-instruct
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `llama-4-scout-17b-16e-instruct` | Good | Fast | Low |
| `llama-4-maverick-17b-128e-instruct` | Best | Medium | Medium |
| `llama-3.3-70b-instruct` | Best | Medium | Medium |

**Notes:**
- `llama-4-scout` — Lightweight, fast (recommended default)
- `llama-4-maverick` — High-performance MoE model for complex tasks
- `llama-3.3-70b` — Previous gen, still excellent performance
 - Model IDs vary by account. Use `errpilot providers doctor --provider meta-llama --all-models` (or `GET /v1/models`) to see the exact IDs available to you.

---

### NVIDIA (NIM)

Access to Meta and Nemotron models.

**Get API Key:**

1. Sign up at [build.nvidia.com](https://build.nvidia.com)
2. Create API key

**Configuration:**

```bash
# For Meta models (via NIM)
errpilot config set provider meta
errpilot config set nvidiaKey xxxxxxxxxxxx
errpilot config set metaModel Llama-3.1-405b-instruct

# For Nemotron models
errpilot config set provider nemotron
errpilot config set nvidiaKey xxxxxxxxxxxx
errpilot config set nemotronModel nemotron-4-340b-instruct
```

**Recommended Nemotron Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `nemotron-4-340b-instruct` | Best+ | Medium | High |
| `nemotron-4-340b-instruct-128k` | Best+ | Medium | High |

**Notes:**
- `nemotron-4-340b-instruct` — Highest quality for complex tasks
- `nemotron-4-340b-instruct-128k` — Same quality with longer context

**Notes:**
- NIM model IDs vary by deployment and region. Run `errpilot providers doctor --provider nvidia --all-models` to list what you can access.

---

## OpenAI-Compatible

### Custom Endpoints

For providers using OpenAI's API format.

**Configuration:**

```bash
errpilot config set provider openai-compatible
errpilot config set openaiCompatibleKey your-api-key
errpilot config set openaiCompatibleModel your-model
```

**With Custom Base URL:**

```bash
errpilot --base-url https://api.example.com/v1 \
  --api-key sk-... \
  --model your-model \
  "error"
```

**Popular Compatible Providers:**

| Provider | Typical Base URL |
|----------|-------------------|
| vLLM | `http://localhost:8000/v1` |
| LocalAI | `http://localhost:8080/v1` |
| Text Generation WebUI | `http://localhost:5000/v1` |
| llama.cpp server | `http://localhost:8080/v1` |
| LM Studio (if OpenAI mode) | `http://localhost:1234/v1` |
| Together | `https://api.together.xyz/v1` |
| Anyscale | `https://api.endpoints.anyscale.com/v1` |

---

## Provider Comparison

### Quality Ranking

1. **OpenAI (GPT-5.4)** — Best overall
2. **Anthropic (Claude)** — Best explanations
3. **Google (Gemini)** — Good balance
4. **Mistral** — Good European option
5. **Ollama (Local)** — Best for privacy

### Speed Ranking

1. **Ollama (Local)** — Fastest (no network)
2. **Haiku (Anthropic)** — Very fast
3. **GPT-5-mini** — Fast
4. **Gemini 2.5 Flash** — Fast

### Cost Ranking (Low to High)

1. **Ollama** — Free
2. **LM Studio** — Free
3. **DeepSeek** — Very low
4. **GPT-5-mini** — Low
5. **Haiku** — Low
6. **GPT-4.1** — Medium
7. **Claude Sonnet** — Medium
8. **GPT-5.4** — Medium-High
9. **Claude Opus** — High

---

## Environment Variables

Set API keys via environment:

```bash
# OpenAI
export OPENAI_API_KEY=sk-proj-...

# Anthropic
export ANTHROPIC_API_KEY=sk-ant-...

# Google
export GOOGLE_API_KEY=...

# Mistral
export MISTRAL_API_KEY=...

# DeepSeek
export DEEPSEEK_API_KEY=...

# NVIDIA
export NVIDIA_API_KEY=...

# xAI
export XAI_API_KEY=...

# OpenAI-Compatible
export ERRPILOT_API_KEY=...
```

Then use without storing keys:

```bash
errpilot config set provider openai
errpilot "error"
```

---

## Troubleshooting

### Provider Not Working

```bash
# Check configuration
errpilot config list

# Run diagnostics
errpilot providers doctor

# Check specific provider
errpilot providers doctor --provider openai
```

### API Key Issues

```bash
# Verify key is set
errpilot config get openaiKey

# Re-set the key
errpilot config set openaiKey sk-...
```

### Model Not Found

```bash
# List available models
errpilot providers doctor --all-models

# Set correct model
errpilot config set openaiModel gpt-4.1-mini
```

### Ollama Not Found

```bash
# Start Ollama
ollama serve

# Pull model
ollama pull qwen3.5:4b

# Check connectivity
errpilot providers doctor --provider ollama
```

### Rate Limits

If you hit rate limits:

1. Switch to a different provider
2. Use a smaller model
3. Enable caching: `errpilot config set cache true`

---

## Tips

### Start with Ollama

For development, start with local Ollama:

```bash
ollama pull qwen3.5:4b
errpilot config set provider ollama
```

### Use Cloud for Production

For best results in CI/production:

```bash
errpilot config set provider openai
errpilot config set openaiModel gpt-5.4
```

### Switch Per Command

Use flags to temporarily switch:

```bash
# Default is Ollama
errpilot "error"

# Use OpenAI for this one
errpilot --provider openai --model gpt-5.4 "error"
```

### Monitor Usage

Check your provider's dashboard for usage and costs.

---

## Next Steps

- [Configuration Guide](../configuration.md) — Complete configuration reference
- [Getting Started](../getting-started.md) — Quick start guide
- [CI Integration](ci-integration.md) — Set up in CI/CD

---

<div align="center">

**Provider configured?** [Start analyzing errors](../getting-started.md) 🚀

</div>
