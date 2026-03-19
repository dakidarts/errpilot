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
errpilot config set lmstudioModel <model>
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
errpilot config set openaiModel gpt-4o-mini
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gpt-4.1-mini` | Good | Fast | Low |
| `gpt-5.4-mini` | Best | Fast | Medium |
| `gpt-5.4` | Best+ | Medium | High |
| `gpt-4.1` | Best | Medium | Medium |

**Notes:**
- `gpt-5.4` — Best for complex coding and reasoning tasks
- `gpt-4.1-mini` — Best value for general use (recommended default)
- `gpt-5.4-nano` — Fastest/cheapest for simple tasks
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
errpilot config set anthropicModel claude-sonnet-4-6
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `claude-sonnet-4-6-20260121` | Best | Fast | Medium |
| `claude-haiku-4-5-20251001` | Good | Fastest | Low |
| `claude-opus-4-5-20251101` | Best+ | Slow | High |

**Notes:**
- `claude-sonnet-4-6` — Best balance of speed/intelligence (recommended default)
- `claude-haiku-4-5` — Fastest, most cost-efficient for simple tasks
- `claude-opus-4-5` — Best for complex reasoning and code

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
errpilot config set googleModel gemini-3.1-flash
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gemini-2.5-flash` | Best | Fast | Low |
| `gemini-2.5-pro` | Best+ | Medium | Medium |
| `gemini-3.1-flash` | Best | Fastest | Low |
| `gemini-3.1-pro-preview` | Best++ | Medium | High |

**Notes:**
- `gemini-2.5-flash` — Best price/performance (recommended default)
- `gemini-2.5-pro` — Complex reasoning and coding tasks
- `gemini-3.1-flash-lite-preview` — Fastest, most cost-effective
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
errpilot config set mistralModel mistral-large-3
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `mistral-large-3` | Best | Medium | Medium |
| `magistral-1.2` | Best+ | Medium | Medium-High |
| `devstral-2` | Best (Code) | Fast | Medium |
| `ministral-3` | Good | Fastest | Low |

**Notes:**
- `mistral-large-3` — Best general purpose model (recommended default)
- `magistral-1.2` — Reasoning-focused for complex tasks
- `devstral-2` — Code-optimized model
- `ministral-3` — Edge-optimized, fastest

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
errpilot config set alibabaModel qwen3.5-235b-a22b
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `qwen3.5-235b-a22b` | Best | Fast | Medium |
| `qwen3.5-30b-a3b` | Good | Fastest | Low |
| `qwen-max` | Best+ | Medium | High |

**Notes:**
- `qwen3.5-235b-a22b` — Best balance (recommended default)
- `qwen3.5-30b-a3b` — Cost-effective mid-sized model
- `qwen-max` — Highest quality for complex tasks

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
errpilot config set deepseekModel deepseek-v3-0324
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `deepseek-v3-0324` | Best | Fast | Low |
| `deepseek-r1` | Best+ (Reasoning) | Medium | Low |
| `deepseek-chat` | Good | Fastest | Lowest |

**Notes:**
- `deepseek-v3-0324` — Latest V3 update, best overall (recommended default)
- `deepseek-r1` — Reasoning-optimized for complex tasks
- `deepseek-chat` — Fast, cost-effective for simple tasks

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
errpilot config set zaiModel glm-4.5
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `glm-4.5` | Best | Fast | Medium |
| `glm-4.5-air` | Good | Fastest | Low |
| `glm-5` | Best+ | Medium | High |

**Notes:**
- `glm-4.5` — Best balance with reasoning/coding/agent capabilities (recommended default)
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
errpilot config set nvidiaModel nemotron-3-super

# For Nemotron models
errpilot config set provider nemotron
errpilot config set nvidiaKey xxxxxxxxxxxx
errpilot config set nemotronModel nemotron-3-ultra
```

**Recommended Nemotron Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `nemotron-3-ultra` | Best+ | Medium | High |
| `nemotron-3-super` | Best | Fast | Medium |
| `nemotron-3-nano` | Good | Fastest | Low |

**Notes:**
- `nemotron-3-ultra` (~500B) — Highest quality for complex tasks
- `nemotron-3-super` (~100B) — Best balance (recommended default)
- `nemotron-3-nano` (31.6B) — Fast, efficient for edge deployment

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
3. **GPT-4o-mini** — Fast
4. **Gemini Flash** — Fast

### Cost Ranking (Low to High)

1. **Ollama** — Free
2. **LM Studio** — Free
3. **DeepSeek** — Very low
4. **GPT-4o-mini** — Low
5. **Haiku** — Low
6. **GPT-4o** — Medium
7. **Claude Sonnet** — Medium
8. **GPT-4-Turbo** — Medium-High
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
