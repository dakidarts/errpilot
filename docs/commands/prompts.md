# Prompt Templates Command

ErrPilot supports framework-specific prompt templates in `/prompts`. Use the `prompts` command to list, inspect, or search them.

## List Templates

```bash
errpilot prompts list
errpilot prompts list --json
```

Shows the prompt name plus metadata such as `title`, `tags`, and a short summary.

## Show a Template

```bash
errpilot prompts show django
errpilot prompts show django --json
```

Outputs the metadata and full content for the template.

## Search Templates

```bash
errpilot prompts search react
errpilot prompts search "stack trace" --json
errpilot prompts search react --tag frontend
errpilot prompts search django --title-only
```

Searches by name, title, tags, or summary.
Use `--tag` to filter by tag and `--title-only` to search only template titles.

## Template Format (Frontmatter)

```md
---
title: Django Debugging
tags:
  - python
  - django
  - web
---
Your prompt content here...
```

Frontmatter is optional, but helps the CLI and VS Code extension surface rich metadata.
