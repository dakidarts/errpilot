<div align="center">

# 🚀 ErrPilot

### Your Self-healing runtime incident responder.

**ErrPilot turns raw errors into clear explanations and fixes — in seconds.**

[![npm version](https://img.shields.io/npm/v/errpilot.svg)](https://www.npmjs.com/package/errpilot)
[![PyPI version](https://img.shields.io/pypi/v/errpilot.svg)](https://pypi.org/project/errpilot/)
[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/dakidarts.errpilot-vscode.svg)](https://marketplace.visualstudio.com/items?itemName=dakidarts.errpilot-vscode)

![ErrPilot Banner](assets/img/Banner.jpg)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

</div>

---

**ErrPilot** is a CLI that translates cryptic compiler/runtime errors into plain‑English explanations with concrete fixes. It runs locally with Ollama or across best‑in‑class cloud providers — and it’s built for CI, batch logs, and real-world debugging.

## 🎬 Demo (GIFs Coming)

- Error → Explanation → Fix
- Log file → Patch + Diff
- CI output → Annotations

## ✨ Features

- 🧠 **Plain‑English explanations** — No more deciphering cryptic errors
- 💡 **Actionable fixes** — With real code suggestions
- ⚡ **Fix Mode** — Patch + diff straight from error logs
- 🧪 **CI‑ready** — GitHub Actions annotations + JSON output
- 🗂 **Batch mode** — Analyze many logs at once
- 📁 **Context‑aware mode** — Add files or a project root with `--context`
- ✅ **Confidence fallback** — Low‑confidence tips + Stack Overflow search hints
- 🧭 **Quickstart** — Self‑diagnostic + sample analysis with `--quickstart`
- 🌍 **Multi‑provider** — Ollama, OpenAI, Anthropic, Google, Mistral, DeepSeek, and more
- 🧩 **Plugin system** — Extend language intelligence easily
- 🧬 **Prompt registry** — Community templates in `/prompts` (auto-indexed to `.errpilot-prompt-index.json`)
- 🧼 **Secret redaction** — Scrubs tokens before sending to LLMs
- 🧠 **Smart cache** — Faster repeat error analysis
- 🛰️ **Opt‑in telemetry** — Anonymous error stats to guide plugin development
- 📊 **Usage stats** — Provider + model, tokens, cache savings, and local tok/s

## 📦 Installation

```bash
# Node.js 22+ (npm)
npm install -g errpilot
```

```bash
# Python 3.10+ (PyPI)
pip install errpilot
```

## 🚀 Quick Start

```bash
# Pipe an error
python app.py 2>&1 | errpilot

# Run a command
errpilot run npm test

# Fix mode from a log
errpilot fix error.log

# Context-aware analysis
errpilot "TypeError: x is not a function" --context ./src/utils.js

# Quickstart (self-diagnostic + sample analysis)
errpilot --quickstart
```

## ⚙️ Configuration Guide

### Quick Provider Setup

```bash
# Local (Ollama)
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b

# Local (LM Studio)
errpilot config set provider lmstudio
errpilot config set lmstudioHost http://localhost:1234
errpilot config set lmstudioModel llama-3.1-8b-instruct

# OpenAI
errpilot config set provider openai
errpilot config set openaiKey sk-your-key-here
errpilot config set openaiModel gpt-4.1-mini

# Anthropic
errpilot config set provider anthropic
errpilot config set anthropicKey sk-your-key-here
errpilot config set anthropicModel claude-sonnet-4-20250514

# Google (Gemini)
errpilot config set provider google
errpilot config set googleKey your-key-here
errpilot config set googleModel gemini-2.5-flash

# Z.ai / GLM
errpilot config set provider zai
errpilot config set zaiKey your-key-here
errpilot config set zaiModel glm-4.7

# Provider fallback chain
errpilot config set providerFallbacks openai,anthropic
errpilot config set providerAutoFallback true
```

### Supported Providers

| Provider | Provider ID | API Key Config | API Key Env |
| --- | --- | --- | --- |
| Ollama (local) | `ollama` | — | — |
| LM Studio (local) | `lmstudio` | — | — |
| OpenAI | `openai` | `openaiKey` | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | `anthropicKey` | `ANTHROPIC_API_KEY` |
| Google (Gemini) | `google` | `googleKey` | `GOOGLE_API_KEY` |
| Mistral | `mistral` | `mistralKey` | `MISTRAL_API_KEY` |
| DeepSeek | `deepseek` | `deepseekKey` | `DEEPSEEK_API_KEY` |
| xAI (Grok) | `xai` | `xaiKey` | `XAI_API_KEY` |
| Alibaba/Qwen (DashScope) | `alibaba` | `alibabaKey` | `DASHSCOPE_API_KEY` |
| Kimi (Moonshot) | `kimi` | `kimiKey` | `MOONSHOT_API_KEY` |
| Z.ai/GLM | `zai` | `zaiKey` | `ZAI_API_KEY` |
| NVIDIA (NIM) | `nvidia` | `nvidiaKey` | `NVIDIA_API_KEY` |
| Meta Llama API (official) | `meta-llama` | `llamaKey` | `LLAMA_API_KEY` |
| Meta (via NIM) | `meta` | `nvidiaKey` | `NVIDIA_API_KEY` |
| Nemotron (via NIM) | `nemotron` | `nvidiaKey` | `NVIDIA_API_KEY` |
| OpenAI-Compatible | `openai-compatible` | `openaiCompatibleKey` | `ERRPILOT_API_KEY` |
| Groq (LPU inference) | `groq` | `groqKey` | `GROQ_API_KEY` |
| Together AI | `together` | `togetherKey` | `TOGETHER_API_KEY` |
| Fireworks AI | `fireworks` | `fireworksKey` | `FIREWORKS_API_KEY` |
| DeepInfra | `deepinfra` | `deepinfraKey` | `DEEPINFRA_API_KEY` |
| OpenRouter | `openrouter` | `openrouterKey` | `OPENROUTER_API_KEY` |
| Cerebras | `cerebras` | `cerebrasKey` | `CEREBRAS_API_KEY` |
| SambaNova | `sambanova` | `sambanovaKey` | `SAMBANOVA_API_KEY` |
| Azure OpenAI | `azure` | `azureKey` | `AZURE_OPENAI_API_KEY` |
| Perplexity (Sonar) | `perplexity` | `perplexityKey` | `PERPLEXITY_API_KEY` |
| AI21 Labs (Jamba) | `ai21` | `ai21Key` | `AI21_API_KEY` |
| Cohere | `cohere` | `cohereKey` | `COHERE_API_KEY` |
| Hugging Face Inference | `huggingface` | `huggingfaceKey` | `HF_TOKEN` |
| AWS Bedrock (OpenAI-compatible) | `bedrock` | `bedrockKey` | `AWS_BEARER_TOKEN_BEDROCK` |
| Chutes.ai | `chutes` | `chutesKey` | `CHUTES_API_KEY` |

The Python CLI supports the same provider IDs plus MiniMax (`minimax`) and uses snake_case config keys (for example, `cohere_key` and `cohere_model`).

### Providers Command

```bash
errpilot providers
errpilot providers --details
errpilot providers --active
errpilot providers --provider openai --details
errpilot providers --env
errpilot providers --missing
errpilot providers --perf
errpilot providers --hint-only --missing # includes baseUrl/host in JSON/JSONL
errpilot providers --json
errpilot providers --jsonl
errpilot providers --hint-only --jsonl --missing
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
      "baseUrl": "http://localhost:11434"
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

### Providers Doctor

```bash
errpilot providers doctor
errpilot providers doctor --active
errpilot providers doctor --provider openai --model gpt-4.1-mini
errpilot providers doctor --timeout 8000
errpilot providers doctor --probe
errpilot providers doctor --latency
errpilot providers doctor --hint-only # includes baseUrl/host in JSON/JSONL
errpilot providers doctor --doctor-all
errpilot providers doctor --all-models
errpilot providers doctor --all-models 170
errpilot providers doctor --hint-only --json
errpilot providers doctor --latency --json
errpilot providers doctor --latency --json --hint-only
errpilot providers doctor --hint-only --jsonl
errpilot providers doctor --hint-only --jsonl --auto
errpilot providers doctor --json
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

Note: `type: "auto"` entries are emitted only when `--auto` is enabled.

### OpenAI-Compatible Providers

```bash
errpilot --provider openai-compatible --base-url http://localhost:8000/v1 --model mistral
```

### Prompt Templates

```bash
errpilot prompts list
errpilot prompts show django
errpilot prompts search react
errpilot prompts search react --tag frontend
errpilot prompts search django --title-only
errpilot prompts search react --tag-only
errpilot prompts list --tag-only python
errpilot prompts list --format plain
errpilot prompts list --sort tag-count
errpilot prompts list --format plain --no-header
errpilot prompts list --columns name,tags
errpilot prompts list --format markdown
errpilot prompts list --columns name,tags --format json
errpilot prompts list --format csv
errpilot prompts list --format markdown --no-header
errpilot prompts list --format csv --no-header
errpilot prompts list --format csv --columns name,tags --no-header
errpilot prompts show django --format markdown --columns name,summary,content
errpilot prompts tags
errpilot prompts tags --top 5
errpilot prompts tags --contains web
errpilot prompts tags --json --top 10
errpilot prompts tags --min-count 3
errpilot prompts tags --sort name
errpilot prompts tags --format plain
errpilot prompts tags --reverse
errpilot prompts tags --format plain --no-header
errpilot prompts tags --jsonl
errpilot prompts tags --group-by first-letter
errpilot prompts tags --group-by count-bucket
errpilot prompts tags --format markdown
errpilot prompts tags --format csv
errpilot prompts cache inspect
errpilot prompts cache inspect --format table
errpilot prompts cache inspect --format plain
errpilot prompts cache inspect --format jsonl
errpilot prompts cache inspect --format jsonl --no-header
errpilot prompts cache rebuild
errpilot prompts cache clear
```

## 📚 Docs

- [`docs/README.md`](https://github.com/dakidarts/errpilot/blob/main/docs/README.md) — Landing page + examples
- [`docs/cli-reference.md`](https://github.com/dakidarts/errpilot/blob/main/docs/cli-reference.md) — Full CLI reference
- [`docs/guides/ci-integration.md`](https://github.com/dakidarts/errpilot/blob/main/docs/guides/ci-integration.md) — GitHub Actions and CI workflows

### Common Configs

```bash
errpilot config set theme neon
errpilot config set cache true
errpilot config set cacheTtlHours 48
errpilot config set redact true
errpilot config set redactEmails false
```

### View/Reset

```bash
errpilot config list
errpilot config get provider
errpilot config reset
```

### Example Output

```
──────────────────────────────────────────────────────────
  🚀 ErrPilot Analysis
──────────────────────────────────────────────────────────

❌ Error Detected: TypeError

🧠 What it means:
You're trying to add a string and an integer together,
which Python doesn't allow.

📍 Where:
line 42 in app.py

🔍 Root Cause:
Python requires explicit type conversion when combining
different types with the + operator.

💡 Fix:
Convert the integer to a string first:
  result = str(age) + " years old"

🔗 Related:
Use f-strings for cleaner formatting:
  result = f"{age} years old"

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

## 🧰 CLI Flags

```bash
errpilot --provider openai "your error"   # Override provider
errpilot --model llama3 "your error"      # Override model
errpilot --api-key sk-... "your error"    # Override API key
errpilot --base-url https://api... "your error"  # Override base URL
errpilot --provider-fallbacks openai anthropic "your error"  # Node: ordered fallback providers
errpilot --provider-fallbacks openai,anthropic "your error"  # Python: CSV fallback providers
errpilot --no-provider-auto-fallback "your error"  # Disable standard auto fallback chain
errpilot --json "your error"              # Structured JSON output
errpilot --raw "your error"               # Raw LLM response
errpilot --no-cache "your error"          # Disable cache
errpilot --cache-ttl 6 "your error"       # Cache TTL in hours
errpilot --no-redact "your error"         # Disable redaction
errpilot --redact-emails "your error"     # Redact emails too
errpilot --no-color "your error"          # Disable ANSI colors
errpilot --ci "your error"                # GitHub Actions annotations + exit code
errpilot --theme ocean "your error"       # Theme: neon (default), mono, ocean, terminal-green, sunset
errpilot --no-highlight "your error"      # Disable code highlighting
errpilot -v                                # Show version
```

Note: In Node, highlighting uses token-based syntax coloring. In Python, highlighting is heuristic line tinting for code-like lines.

### Fix Mode Flags

```bash
errpilot fix error.log --block 0           # Pick error block (0-based)
errpilot fix error.log --max-files 4       # Limit files to patch
errpilot fix error.log --context-lines 80  # Snippet context size
errpilot fix error.log --full-file         # Always include full file
errpilot fix error.log --snippet           # Force snippets only
errpilot fix error.log --include src/a.js  # Add extra file context
errpilot fix error.log --diff-only         # Only diff section
errpilot fix error.log --apply             # Apply diff to working tree
errpilot fix error.log --apply --test npm test
errpilot fix error.log --code-only         # Only patched code section
errpilot fix error.log --out fix.txt       # Write output to file
errpilot fix --stdin                       # Read log from stdin
errpilot fix error.log --apply-check       # Validate diff applies cleanly
errpilot fix error.log --tui               # Interactive Fix Review (select hunks)
errpilot fix error.log --apply --apply-stage
errpilot fix error.log --apply --apply-backup
errpilot fix error.log --apply --apply-backup fix.patch
errpilot fix error.log --apply --test npm test --apply-rollback
errpilot fix error.log --watch                     # Live Fix: re-run when log changes
errpilot fix error.log --watch --watch-interval 2  # Poll interval (seconds)
errpilot fix error.log --watch --auto-apply-safe   # Auto-apply tiny diffs
errpilot fix error.log --watch --auto-apply-max-lines 8
errpilot fix pwd --file src/index.js "Fix runtime crash"
errpilot fix pwd --dir src --discover --security
```

### Themes

```bash
errpilot themes list
errpilot themes list --custom-only
errpilot themes export themes.json
errpilot themes export themes.json --only-custom
errpilot themes import themes.json
errpilot themes import themes.json --replace
errpilot themes import themes.json --replace-defaults
errpilot themes import themes.json --replace-defaults
errpilot themes set my-theme
errpilot themes preview
errpilot themes preview --active
errpilot themes template theme-template.json
errpilot themes validate themes.json
errpilot themes validate themes.json --strict
errpilot config set theme terminal-green
```

### Theme Gallery

| Theme | Preview |
| --- | --- |
| `neon` | <span style="display:inline-block;width:12px;height:12px;background:#00B3FF;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#FFB000;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#2BD67B;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#FF4D4F;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#6B7280;border-radius:2px;"></span> |
| `mono` | <span style="display:inline-block;width:12px;height:12px;background:#E5E7EB;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#9CA3AF;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#D1D5DB;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#F3F4F6;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#6B7280;border-radius:2px;"></span> |
| `ocean` | <span style="display:inline-block;width:12px;height:12px;background:#38BDF8;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#A3E635;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#22C55E;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#F97316;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#94A3B8;border-radius:2px;"></span> |
| `terminal-green` | <span style="display:inline-block;width:12px;height:12px;background:#22C55E;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#16A34A;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#4ADE80;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#F97316;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#65A30D;border-radius:2px;"></span> |
| `sunset` | <span style="display:inline-block;width:12px;height:12px;background:#F97316;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#F43F5E;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#FDBA74;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#EF4444;border-radius:2px;"></span> <span style="display:inline-block;width:12px;height:12px;background:#A855F7;border-radius:2px;"></span> |

### Diagnostics & Cache

```bash
errpilot diagnose        # Environment & provider check
errpilot check build.log # CI guardrails: fail on critical errors
errpilot cache clear     # Clear response cache
```

### CI Mode (GitHub Actions)

```bash
errpilot --ci "error text"
errpilot run --ci npm test
```

Example workflow: `.github/workflows/errpilot-ci.yml`

### Batch Log Ingestion

```bash
errpilot batch build.log
errpilot batch build.log test.log --summary-only
errpilot batch build.log --json
errpilot batch - --ci    # Read from stdin and emit annotations
```

## 🧩 Built-In Plugins

ErrPilot ships with built-in plugins for enhanced error analysis:

| Plugin | Language | Features |
| --- | --- | --- |
| 🐍 Python | Python | Error type catalog, traceback parsing |
| 🟨 JavaScript | JS/Node.js | Stack trace parsing, Node error codes |
| 🦀 Rust | Rust | Borrow checker, lifetime errors, error code links |
| 🐹 Go | Go | Panic analysis, nil pointer, concurrency errors |
| 🐘 PHP | PHP | Fatal/parse error parsing, stack trace hints |
| ♯ C# | C#/.NET | Exception summaries, stack trace locations |
| 🧱 C | C | Compiler/linker/runtime memory hints |
| 🧩 C++ | C++ | Template/overload errors, linker hints |
| 💎 Ruby | Ruby | Error type catalog, stack trace parsing |
| ☕ Java | Java | Exception summaries, stack trace parsing |
| 🎯 Dart/Flutter | Dart | Widget/runtime errors, stack trace parsing |
| 🧠 Kotlin | Kotlin | Exception summaries, stack trace parsing |
| 🍎 Swift | Swift | Optional/array errors, stack trace parsing |

### List plugins

```bash
errpilot plugins
```

### Contributing a plugin

Want to add support for a new language? Create a file in `packages/cli-node/src/plugins/` that exports:

```javascript
export function analyzeMyLanguage(errorText) {
  // Return enhanced context string or null
}

export const meta = {
  language: 'mylanguage',
  name: 'My Language Analyzer',
};
```

Then register it in `packages/cli-node/src/plugins/index.js`. Open a PR!

## 🤝 Contributing

Contributions are welcome! Whether it's:

- 🧩 New language plugins
- 📝 Better prompt templates
- 🐛 Bug fixes
- 📖 Documentation improvements

## 📄 License

MIT © [ErrPilot Contributors](LICENSE)

---

<div align="center">

**Stop guessing. Start fixing.** 🚀

</div>
