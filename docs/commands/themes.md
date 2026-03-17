# `errpilot themes` — Manage Themes

**Customize ErrPilot's color themes.**

---

## Synopsis

```bash
errpilot themes <subcommand> [options]
```

---

## Description

The `themes` command manages color themes for ErrPilot output. You can:

- List available themes
- Preview themes in your terminal
- Export and import custom themes
- Create theme templates
- Validate theme files

---

## Subcommands

### `errpilot themes list`

List all available themes.

```bash
errpilot themes list
```

**Options:**

| Option | Description |
|--------|-------------|
| `--custom-only` | List only custom themes |

**Example Output:**

```
  🎨 Themes
  ──────────────
  neon
  mono
  ocean
  terminal-green
  sunset
  my-custom-theme
```

---

### `errpilot themes export <file>`

Export themes to a JSON file.

```bash
errpilot themes export themes.json
```

**Options:**

| Option | Description |
|--------|-------------|
| `--only-custom` | Export only custom themes |

**Examples:**

```bash
# Export all themes
errpilot themes export themes.json

# Export only custom themes
errpilot themes export themes.json --only-custom
```

---

### `errpilot themes import <file>`

Import custom themes from a JSON file.

```bash
errpilot themes import themes.json
```

**Options:**

| Option | Description |
|--------|-------------|
| `--replace` | Replace all existing custom themes |
| `--replace-defaults` | Use imported themes as the only themes |
| `--set-active <name>` | Set active theme after import |
| `--strict` | Fail if unknown keys are present |

**Examples:**

```bash
# Import themes
errpilot themes import themes.json

# Replace existing custom themes
errpilot themes import themes.json --replace

# Import and set as active
errpilot themes import themes.json --replace-defaults --set-active my-theme

# Strict validation
errpilot themes import themes.json --strict
```

---

### `errpilot themes preview`

Preview all themes in the terminal.

```bash
errpilot themes preview
```

**Options:**

| Option | Description |
|--------|-------------|
| `--active` | Preview only the active theme |

**Example Output:**

```
  Theme: neon
  ──────────────────────────────────────────────────────
  ❌ TypeError Detected
  🧠 What happened: ...

  Theme: ocean
  ──────────────────────────────────────────────────────
  ❌ TypeError Detected
  🧠 What happened: ...
```

---

### `errpilot themes template [file]`

Generate a sample theme JSON template.

```bash
errpilot themes template
errpilot themes template my-theme.json
```

**Example Output:**

```json
{
  "my-theme": {
    "primary": "#00B3FF",
    "accent": "#FFB000",
    "success": "#2BD67B",
    "danger": "#FF4D4F",
    "muted": "#6B7280"
  }
}
```

---

### `errpilot themes validate <file>`

Validate a theme JSON file without making changes.

```bash
errpilot themes validate themes.json
```

**Options:**

| Option | Description |
|--------|-------------|
| `--strict` | Fail if unknown keys are present |

---

## Theme Structure

Themes are defined with five color keys:

```json
{
  "theme-name": {
    "primary": "#00B3FF",
    "accent": "#FFB000",
    "success": "#2BD67B",
    "danger": "#FF4D4F",
    "muted": "#6B7280"
  }
}
```

| Key | Usage |
|-----|-------|
| `primary` | Main text, headers |
| `accent` | Highlights, important elements |
| `success` | Success messages, checkmarks |
| `danger` | Errors, warnings |
| `muted` | Dimmed text, secondary info |

---

## Built-in Themes

| Theme | Description |
|-------|-------------|
| `neon` | Default theme with bright colors |
| `mono` | Monochrome/grayscale theme |
| `ocean` | Blue/green ocean-inspired colors |
| `terminal-green` | Classic terminal green |
| `sunset` | Warm orange/red sunset colors |

---

## Examples

### Preview All Themes

```bash
errpilot themes preview
```

### Preview Active Theme

```bash
errpilot themes preview --active
```

### Create a Custom Theme

```bash
# Generate template
errpilot themes template my-theme.json

# Edit the file with your colors
# Then import it
errpilot themes import my-theme.json

# Set as active theme
errpilot config set theme my-theme
```

### Export Custom Themes

```bash
errpilot themes export my-themes.json --only-custom
```

### Share Themes

```bash
# Export your custom themes
errpilot themes export themes.json --only-custom

# Share the file, others can import:
errpilot themes import themes.json
```

---

## Example Theme File

```json
{
  "my-theme": {
    "primary": "#00B3FF",
    "accent": "#FFB000",
    "success": "#2BD67B",
    "danger": "#FF4D4F",
    "muted": "#6B7280"
  },
  "another-theme": {
    "primary": "#E5E7EB",
    "accent": "#9CA3AF",
    "success": "#22C55E",
    "danger": "#EF4444",
    "muted": "#6B7280"
  }
}
```

---

## Using Themes

### Set Default Theme

```bash
errpilot config set theme ocean
```

### Override Per Command

```bash
errpilot --theme sunset "error"
```

### Preview Before Setting

```bash
errpilot themes preview
errpilot config set theme ocean
```

---

## Tips

### Test Theme Visibility

Preview themes in your actual terminal:

```bash
errpilot themes preview
```

### Create High-Contrast Themes

For better accessibility, ensure good contrast between colors.

### Export Before Reset

Backup your custom themes before resetting:

```bash
errpilot themes export backup.json --only-custom
errpilot config reset
errpilot themes import backup.json
```

### Theme Naming

Use descriptive names for custom themes:

```json
{
  "high-contrast": { ... },
  "dark-mode": { ... },
  "light-mode": { ... }
}
```

---

## Troubleshooting

### Invalid Theme File

```bash
# Validate before importing
errpilot themes validate themes.json

# Check JSON syntax
cat themes.json | jq .
```

### Theme Not Found

```bash
# List available themes
errpilot themes list

# Check if custom theme was imported
errpilot themes list --custom-only
```

### Colors Look Wrong

Preview the theme first:

```bash
errpilot themes preview --active
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot config`](config.md) | Set default theme |
| [CLI Reference](../cli-reference.md) | All command-line options |

---

## Next Steps

- [CLI Reference](../cli-reference.md) — All command-line options
- [Configuration Guide](../configuration.md) — Set default theme
- [Getting Started](../getting-started.md) — Quick start guide

---

<div align="center">

**Want a custom look?** Create your own [theme template](#errpilot-themes-template-file) 🎨

</div>
