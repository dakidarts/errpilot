# Prompt Templates Command

ErrPilot supports framework-specific prompt templates in `/prompts`. Use the `prompts` command to list, inspect, or search them.
Prompt templates are indexed into a local cache file (`.errpilot-prompt-index.json`) for fast lookups.

## List Templates

```bash
errpilot prompts list
errpilot prompts list --json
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
```

Shows the prompt name plus metadata such as `title`, `tags`, and a short summary.

## Show a Template

```bash
errpilot prompts show django
errpilot prompts show django --json
errpilot prompts show django --format markdown --columns name,title,tags
errpilot prompts show django --format json --columns name,summary
errpilot prompts show django --format plain --columns name,tags
errpilot prompts show django --format markdown --columns name,summary,content
```

Outputs the metadata and full content for the template.

## Search Templates

```bash
errpilot prompts search react
errpilot prompts search "stack trace" --json
errpilot prompts search react --tag frontend
errpilot prompts search django --title-only
errpilot prompts search react --tag-only
```

Searches by name, title, tags, or summary.
Use `--tag` to filter by tag, `--title-only` to search only template titles, and `--tag-only` to match tags only.

## List Tags

```bash
errpilot prompts tags
errpilot prompts tags --json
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
```

Prints all tags with counts.

## Prompt Cache

```bash
errpilot prompts cache inspect
errpilot prompts cache inspect --json
errpilot prompts cache inspect --format table
errpilot prompts cache inspect --format plain
errpilot prompts cache inspect --format jsonl
errpilot prompts cache inspect --format jsonl --no-header
errpilot prompts cache rebuild
errpilot prompts cache clear
```

Use `inspect` to see cache metadata, `rebuild` to refresh the index, and `clear` to delete the cache file.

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
