# Plugin System

ErrPilot loads language plugins dynamically from JSON files.

## Location

- Default: `./plugins/*.json`
- Override: set `ERRPILOT_PLUGINS_DIR=/path/to/plugins`

## Plugin Schema

```json
{
  "id": "python",
  "label": "Python",
  "language": ["python"],
  "description": "Traceback parsing and common runtime errors.",
  "rules": [
    {"pattern": "TypeError", "message": "TypeError: often caused by mismatched types."},
    {"pattern": "E(\\d{4})", "template": "Rust error code: E{1} (https://doc.rust-lang.org/error_codes/E{1}.html)"}
  ],
  "links": ["https://example.com/docs"]
}
```

### Fields

- `id`: unique plugin id.
- `label`: display name.
- `language`: list of language keys matched by the detector.
- `rules`: regex rules that add context when matched.
  - `pattern`: regex string.
  - `flags`: `i`, `m`, `s` (optional).
  - `message`: static text to append.
  - `template`: templated text. `{0}` is full match, `{1}`.. are groups.
- `links`: optional list of URLs to append.

## Tips

- Keep rules concise. Short hints are best.
- Use `template` for error codes (Rust, GCC, etc.).
- Prefer multiple small rules over one huge regex.
