# Plugin System

ErrPilot supports a flexible language plugin system that extends error analysis with language-specific hints, patterns, and documentation links. Plugins are loaded dynamically from JSON files.

---

## Overview

Plugins enhance ErrPilot's error detection by:

- Adding language-specific context hints
- Providing regex-based error pattern matching
- Linking to official documentation
- Supporting custom error code lookups

Plugins are **optional** — ErrPilot works without them using general AI-powered analysis. Plugins add targeted, deterministic hints on top of AI responses.

---

## Plugin Location

Plugins are loaded from:

### Default Location

```
./plugins/*.json
```

The default plugins directory is relative to the CLI package installation.

### Custom Location

Override with environment variable:

```bash
export ERRPILOT_PLUGINS_DIR=/path/to/my/plugins
errpilot "TypeError: x is not a function"
```

### Listing Plugins

```bash
# List installed plugins
errpilot plugins list
```

---

## Plugin Schema

A plugin is a JSON file with the following structure:

```json
{
  "id": "python",
  "label": "Python",
  "language": ["python"],
  "description": "Traceback parsing and common runtime errors.",
  "rules": [
    {
      "pattern": "TypeError",
      "message": "TypeError: often caused by mismatched types or calling non-callables."
    },
    {
      "pattern": "ModuleNotFoundError: No module named '(.+)'",
      "template": "Missing module: {1}. Install with: pip install {1}"
    }
  ],
  "links": [
    "https://docs.python.org/3/library/exceptions.html"
  ]
}
```

### Root Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique plugin identifier (e.g., `python`, `rust`, `javascript`) |
| `label` | string | No | Display name. Defaults to `id` if not provided |
| `language` | string\|array | Yes | Language key(s) this plugin applies to. Can be a string or array of strings |
| `description` | string | No | Human-readable description of plugin functionality |
| `rules` | array | No | Array of regex rules for pattern matching |
| `links` | array | No | Array of URLs to append as additional resources |

### Rule Fields

Each rule in the `rules` array supports:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `pattern` | string | Yes | Regular expression pattern to match against error text |
| `message` | string | No | Static message to append when pattern matches |
| `template` | string | No | Templated message with `{0}`, `{1}`, etc. placeholders |
| `flags` | string | No | Regex flags: `i` (case-insensitive), `m` (multiline), `s` (dotall) |

**Note:** Either `message` or `template` must be provided. If both are provided, `template` takes precedence.

### Template Placeholders

Templates support Python-style positional placeholders:

- `{0}` — Full match (entire matched string)
- `{1}`, `{2}`, ... — Capture groups from the regex

Example:
```json
{
  "pattern": "error\\[E(\\d{4})\\]",
  "template": "Rust error code E{1}. See: https://doc.rust-lang.org/error_codes/E{1}.html"
}
```

For error `error[E0277]`, this produces:
```
Rust error code E0277. See: https://doc.rust-lang.org/error_codes/E0277.html
```

---

## Built-in Plugins

ErrPilot ships with plugins for common languages:

| Plugin | Language | Description |
|--------|----------|-------------|
| `python` | Python | Traceback parsing, TypeError, ModuleNotFoundError hints |
| `javascript` | JavaScript/TypeScript | TypeError, ReferenceError, async errors |
| `rust` | Rust | Borrow checker errors, error code links (E0277, etc.) |
| `go` | Go | Panic messages, nil pointer errors |
| `java` | Java | Exception stack traces, common JVM errors |
| `cpp` | C++ | Compilation errors, template instantiation failures |
| `csharp` | C# | .NET exceptions, LINQ errors |
| `ruby` | Ruby | NoMethodError, NameError hints |
| `php` | PHP | Fatal errors, parse errors |
| `swift` | Swift | Optional unwrapping, type errors |
| `kotlin` | Kotlin | NullPointerException, type mismatches |
| `dart` | Dart | Null check errors, async errors |

---

## Creating Custom Plugins

### Example 1: Simple Static Messages

```json
{
  "id": "myframework",
  "label": "MyFramework",
  "language": ["javascript"],
  "description": "Custom hints for MyFramework errors",
  "rules": [
    {
      "pattern": "MyFrameworkError: Database connection failed",
      "message": "Check your DATABASE_URL environment variable and ensure the database is running."
    },
    {
      "pattern": "MyFrameworkError: Invalid configuration",
      "message": "Review your config/myframework.yml for syntax errors."
    }
  ],
  "links": [
    "https://myframework.dev/docs/troubleshooting"
  ]
}
```

### Example 2: Template-based Error Codes

```json
{
  "id": "gcc",
  "label": "GCC",
  "language": ["c", "cpp"],
  "description": "GCC compiler error hints",
  "rules": [
    {
      "pattern": "warning: implicit declaration of function '(.+)'",
      "template": "Function {1} is used without a declaration. Add #include or forward declaration."
    },
    {
      "pattern": "error: expected ';' before (.+)",
      "template": "Missing semicolon before {1}. Check the previous line."
    },
    {
      "pattern": "undefined reference to `(.+)'",
      "template": "Linker error: {1} is not defined. Ensure the object file or library is linked."
    }
  ]
}
```

### Example 3: Case-Insensitive Matching

```json
{
  "id": "docker",
  "label": "Docker",
  "language": ["unknown"],
  "description": "Docker and container error hints",
  "rules": [
    {
      "pattern": "permission denied",
      "flags": "i",
      "message": "Permission denied: Try running with sudo or check file ownership."
    },
    {
      "pattern": "cannot connect to the docker daemon",
      "flags": "i",
      "message": "Docker daemon is not running. Start with: sudo systemctl start docker"
    },
    {
      "pattern": "image not found",
      "flags": "i",
      "message": "Pull the image first: docker pull <image-name>"
    }
  ],
  "links": [
    "https://docs.docker.com/get-started/"
  ]
}
```

### Example 4: Multiple Languages

```json
{
  "id": "sql-errors",
  "label": "SQL Errors",
  "language": ["python", "javascript", "java", "go"],
  "description": "Common SQL error patterns across languages",
  "rules": [
    {
      "pattern": "syntax error (at|near) ['\"]?(.+)['\"]?",
      "template": "SQL syntax error near '{2}'. Check your query syntax."
    },
    {
      "pattern": "relation ['\"]?(.+)['\"]? does not exist",
      "template": "Table {1} does not exist. Verify table name and schema."
    },
    {
      "pattern": "column ['\"]?(.+)['\"]? does not exist",
      "template": "Column {1} does not exist. Check column names in your query."
    },
    {
      "pattern": "duplicate key value violates unique constraint",
      "message": "Unique constraint violation. Check for duplicate entries."
    }
  ],
  "links": [
    "https://www.postgresql.org/docs/current/errcodes-appendix.html"
  ]
}
```

---

## How Plugins Work

### Loading Process

1. On startup, ErrPilot scans the plugins directory for `*.json` files
2. Each valid JSON file is parsed as a plugin
3. Plugins are cached in memory for performance
4. Invalid plugins are silently skipped

### Matching Process

When analyzing an error:

1. **Language Detection**: ErrPilot detects the error language from patterns (file extensions, error keywords)
2. **Plugin Selection**: Plugins matching the detected language are selected
3. **Rule Matching**: Each rule's regex is tested against the error text
4. **Message Generation**: Matching rules generate messages using `message` or `template`
5. **Output**: Plugin messages are appended to the AI response

### Language Detection

Built-in language detection uses these patterns:

| Language | Detection Patterns |
|----------|-------------------|
| `python` | `.py`, `Traceback` |
| `javascript` | `.js`, `TypeError`, `ReferenceError` |
| `typescript` | `.ts`, `TS\d+` |
| `go` | `.go`, `panic:` |
| `rust` | `.rs`, `error[E\d+]` |
| `java` | `.java`, `Exception` |
| `csharp` | `.cs`, `System\.` |
| `cpp` | `.cpp`, `.cxx`, `.hpp` |
| `c` | `.c`, `.h` |
| `ruby` | `.rb` |
| `php` | `.php` |
| `dart` | `.dart` |
| `kotlin` | `.kt` |
| `swift` | `.swift` |

---

## Best Practices

### Writing Effective Rules

1. **Be Specific**: Narrow patterns reduce false positives
   ```json
   // Good
   {"pattern": "ModuleNotFoundError: No module named '.+'", "message": "..."}
   
   // Too broad
   {"pattern": "Error", "message": "..."}
   ```

2. **Use Capture Groups**: Extract useful information for templates
   ```json
   {"pattern": "port (\\d+) already in use", "template": "Port {1} is in use. Find with: lsof -i :{1}"}
   ```

3. **Keep Messages Concise**: Short, actionable hints are most useful
   ```json
   // Good
   {"message": "Check virtual environment: pip install -r requirements.txt"}
   
   // Too verbose
   {"message": "It looks like you might not have the right packages installed. You should probably check if your virtual environment is activated and then try installing..."}
   ```

4. **Use Flags Appropriately**: Case-insensitive for user-facing errors
   ```json
   {"pattern": "file not found", "flags": "i", "message": "..."}
   ```

5. **Link to Documentation**: Provide authoritative references
   ```json
   {"links": ["https://docs.python.org/3/library/exceptions.html"]}
   ```

### Plugin Organization

- **One Language Per Plugin**: Keep plugins focused on a single language
- **Descriptive IDs**: Use clear, unique identifiers
- **Version Control**: Track plugins in your project repository
- **Test Patterns**: Verify regex patterns match expected errors

### Performance Tips

- Limit the number of rules (10-20 per plugin is reasonable)
- Use efficient regex patterns (avoid `.*` when possible)
- Prefer multiple specific patterns over one complex pattern

---

## Testing Plugins

### Manual Testing

```bash
# Test with a sample error
errpilot "ModuleNotFoundError: No module named 'requests'"

# Check plugin is loaded
errpilot plugins list

# Debug output shows plugin hints
errpilot --debug "TypeError: x is not a function"
```

### Regex Testing

Test your regex patterns before adding to plugins:

```python
import re

pattern = r"ModuleNotFoundError: No module named '(.+)'"
error = "ModuleNotFoundError: No module named 'requests'"

match = re.search(pattern, error)
if match:
    print(f"Module: {match.group(1)}")
```

---

## Troubleshooting

### Plugin Not Loading

1. Check JSON syntax:
   ```bash
   python -m json.tool plugins/mypython.json
   ```

2. Verify required fields (`id`, `language`, `rules`)

3. Check plugins directory:
   ```bash
   errpilot plugins list
   ```

4. Ensure file extension is `.json`

### Rules Not Matching

1. Test regex pattern independently
2. Check `flags` field for case sensitivity
3. Verify language detection matches your plugin's language

### Plugin Conflicts

If multiple plugins match the same language, all matching rules are applied. This is usually desired behavior, but you can:

- Use more specific language keys
- Consolidate overlapping rules

---

## API Reference

### Plugin Module (Python)

For advanced usage, the plugin system is implemented in `errpilot/plugins.py`:

```python
from errpilot.plugins import load_plugins, run_plugin, list_plugins

# List all plugins
plugins = list_plugins()

# Load plugins (with cache)
plugins = load_plugins()

# Force reload
plugins = load_plugins(force=True)

# Run plugin rules for a language
hints = run_plugin("python", error_text)
```

---

## Contributing Plugins

To contribute a plugin to the ErrPilot project:

1. Create a JSON file following the schema
2. Test with real error messages
3. Submit a PR to the `plugins/` directory
4. Include example error messages in the PR description

---

## See Also

- [Python CLI Reference](../python-cli.md)
- [Configuration Guide](../configuration.md)
- [Getting Started](../getting-started.md)
