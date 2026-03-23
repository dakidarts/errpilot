# `errpilot plugins` — Language Plugins

**List available language plugins for enhanced error analysis.**

---

## Synopsis

```bash
errpilot plugins
```

---

## Description

The `plugins` command lists all available language plugins that enhance ErrPilot's error analysis capabilities.

Plugins provide:

- Language-specific error parsing
- Enhanced context for LLM analysis
- Better fix suggestions for specific languages
- Runtime observability via `errpilot plugins-observability`

---

## Usage

### List All Plugins

```bash
errpilot plugins
```

**Example Output:**

```
  🧩 Available Plugins
  ─────────────────────────
  ● Python Analyzer (python)
  ● JavaScript Analyzer (javascript)
  ● Rust Analyzer (rust)
  ● Go Analyzer (go)
  ● PHP Analyzer (php)
  ● C# Analyzer (csharp)
  ● C Analyzer (c)
  ● C++ Analyzer (cpp)
  ● Ruby Analyzer (ruby)
  ● Java Analyzer (java)
  ● Dart/Flutter Analyzer (dart)
  ● Kotlin Analyzer (kotlin)
  ● Swift Analyzer (swift)

  Want to add a plugin? Contribute at https://github.com/dakidarts/errpilot
```

---

## Built-In Plugins

ErrPilot includes plugins for these languages:

| Plugin | Language | Features |
|--------|----------|----------|
| 🐍 Python | Python | Error type catalog, traceback parsing |
| 🟨 JavaScript | JS/Node.js | Stack trace parsing, Node error codes |
| 🦀 Rust | Rust | Borrow checker, lifetime errors, error code links |
| 🐹 Go | Go | Panic analysis, nil pointer, concurrency errors |
| 🐘 PHP | PHP | Fatal/parse errors, stack trace hints |
| ♯ C# | C#/.NET | Exception summaries, stack traces |
| 🧱 C | C | Compiler/linker/runtime memory hints |
| 🧩 C++ | C++ | Template/overload errors, linker hints |
| 💎 Ruby | Ruby | Error type catalog, stack traces |
| ☕ Java | Java | Exception summaries, stack traces |
| 🎯 Dart/Flutter | Dart | Widget/runtime errors, stack traces |
| 🧠 Kotlin | Kotlin | Exception summaries, stack traces |
| 🍎 Swift | Swift | Optional/array errors, stack traces |

---

## How Plugins Work

Plugins automatically:

1. **Detect Language** — From error format and file extensions
2. **Parse Errors** — Extract structured information
3. **Enhance Context** — Add language-specific details
4. **Improve Fixes** — Generate relevant suggestions

No configuration needed — plugins work automatically.

---

## Plugin Structure

### Python CLI Plugins (JSON)

Python loads plugins from `./plugins/*.json` (or `ERRPILOT_PLUGINS_DIR`). Example:

```json
{
  "id": "python",
  "label": "Python",
  "language": ["python"],
  "rules": [
    {"pattern": "TypeError", "message": "TypeError: often caused by mismatched types."}
  ]
}
```

### Node CLI Plugins (JS Modules)

Plugins are JavaScript modules that export:

```javascript
export function analyzeMyLanguage(errorText) {
  // Return enhanced context string or null
  return enhancedContext;
}

export const meta = {
  language: 'mylanguage',
  name: 'My Language Analyzer',
};
```

---

## Contributing a Plugin

To contribute a plugin:

1. Create a file in `packages/cli-node/src/plugins/`
2. Export the analysis function and metadata
3. Register it in `packages/cli-node/src/plugins/index.js`
4. Submit a pull request

### Example Plugin

```javascript
// packages/cli-node/src/plugins/myLanguage.js

export function analyzeMyLanguage(errorText) {
  // Check if this is a MyLanguage error
  if (!errorText.includes('MyLanguageError')) {
    return null;
  }

  // Extract relevant information
  const match = errorText.match(/line (\d+)/);
  const line = match ? match[1] : 'unknown';

  // Return enhanced context
  return `MyLanguage Error Analysis:
- Error on line: ${line}
- Common causes: ...
- Suggested fixes: ...`;
}

export const meta = {
  language: 'mylanguage',
  name: 'My Language Analyzer',
};
```

### Register the Plugin

```javascript
// packages/cli-node/src/plugins/index.js
import { analyzeMyLanguage, meta } from './myLanguage.js';

export function listPlugins() {
  return [
    // ... existing plugins
    meta,
  ];
}

export function analyzeError(errorText) {
  // ... existing analysis
  const result = analyzeMyLanguage(errorText);
  if (result) return result;
  // ... rest of analysis
}
```

---

## Tips

### Plugin Detection

Plugins automatically detect the language from error format.

### Multiple Languages

If your project uses multiple languages, all relevant plugins may contribute.

### Plugin Order

Plugins are checked in order; first match wins.

---

## Troubleshooting

### Plugin Not Loading

Ensure the plugin is registered in `packages/cli-node/src/plugins/index.js`.

### Plugin Not Detecting Errors

Check that your plugin returns `null` for non-matching errors.

### Plugin Errors

Check the plugin code for syntax errors.

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot`](analyze.md) | Analyze errors |
| [`errpilot fix`](fix.md) | Generate fixes |
| [`errpilot plugins-observability`](plugins-observability.md) | Inspect plugin runtime observability history |
| [Contributing](../contributing.md) | How to contribute |

---

## Next Steps

- [Contributing Guide](../contributing.md) — How to contribute plugins
- [Analyze Command](analyze.md) — Use plugins for error analysis
- [GitHub Repository](https://github.com/dakidarts/errpilot) — Submit your plugin

---

<div align="center">

**Want to add a language?** [Contribute a plugin](../contributing.md) 🧩

</div>
