# Prompt Template Registry

This folder hosts framework-specific prompt templates that contributors can submit to improve ErrPilot’s accuracy.

## How It Works

- Templates are **opt-in** snippets that can be wired into the prompt builder in future releases.
- Keep templates **small, focused, and framework-specific**.
- Avoid sensitive data or user-specific content.

## Suggested Naming

Use `framework-name.md` with a short header and a prompt body.

Examples:

- `django.md`
- `express.md`
- `react.md`
- `fastapi.md`

## Template Structure

Each template should include:

- **Framework name**
- **Common error patterns**
- **Fix heuristics** (short)
- **Gotchas / conventions**

## Example (Skeleton)

```
# React

## Error patterns
- Hooks rules violations
- Component render errors

## Fix heuristics
- Ensure hooks are called unconditionally
- Check component props and default values

## Gotchas
- Hooks must be in top-level scope
```

When submitting a template, keep it concise and focused.
