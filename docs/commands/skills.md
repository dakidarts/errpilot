# `errpilot skills` — Skills Discovery

**Discover ErrPilot builtin skills plus configured skills from Codex, Claude, VS Code, and custom paths.**

---

## Synopsis

```bash
errpilot skills list
errpilot skills list --json
errpilot skills list --verbose
```

---

## Description

The `skills` command discovers and reports skill configurations from:

- **ErrPilot builtin skills** — Prebuilt dev/prod incident handling playbooks
- **Codex** — Global and workspace skill directories
- **Claude** — Global and workspace skill directories
- **VS Code** — Workspace skills.json configurations
- **Custom paths** — User-specified skill directories

Skills provide domain-specific guidance that can be injected into analysis and fix prompts for more contextual and accurate responses.

---

## Subcommands

### `errpilot skills list`

List all discovered skill sources and their contents.

```bash
# List all skills
errpilot skills list

# List with JSON output
errpilot skills list --json

# List with verbose details
errpilot skills list --verbose

# List only existing sources
errpilot skills list --existing-only
```

**Example Output:**
```
  🧩 Skills Discovery
  ─────────────────────────────────────
  Workspace: /path/to/project
  
  Discovered Sources:
  
  1. codex-global (~/.codex/skills)
     Status: ✓ Exists
     Skills: 12
     Top skills: api-testing, database-migration, error-handling...
  
  2. claude-global (~/.claude/skills)
     Status: ✓ Exists
     Skills: 8
     Top skills: react-patterns, typescript-best-practices...
  
  3. codex-workspace (.codex/skills)
     Status: ✓ Exists
     Skills: 5
     Top skills: project-auth, project-deployment...
  
  4. claude-workspace (.claude/skills)
     Status: ✗ Not found
  
  5. vscode-workspace (.vscode/skills.json)
     Status: ✓ Exists
     Skills: 3
     Top skills: testing, linting, build-optimization
  
  Total Skills: 28
  Active Sources: 4/5
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--json` | Output structured JSON | Disabled |
| `--verbose` | Show detailed skill info | Disabled |
| `--existing-only` | Only show existing sources | Disabled |
| `--workspace <path>` | Override workspace root | Current dir |
| `--custom-paths <path...>` | Additional custom paths | — |

---

## Skill Sources

### Discovery Locations

ErrPilot checks the following locations for skills:

| Source | Platform | Path | Type |
|--------|----------|------|------|
| **errpilot-builtin** | ErrPilot | `errpilot://builtin/skills` | Builtin |
| **codex-global** | Codex | `~/.codex/skills` | Directory |
| **claude-global** | Claude | `~/.claude/skills` | Directory |
| **codex-workspace** | Codex | `<workspace>/.codex/skills` | Directory |
| **claude-workspace** | Claude | `<workspace>/.claude/skills` | Directory |
| **vscode-workspace** | VS Code | `<workspace>/.vscode/skills.json` | JSON file |
| **custom-N** | Custom | User-specified paths | Directory |

---

### Skill Directory Structure

Skills in directories follow this structure:

```
skills/
├── api-testing/
│   └── SKILL.md
├── database-migration/
│   └── SKILL.md
├── error-handling/
│   └── SKILL.md
└── react-patterns/
    └── SKILL.md
```

Each skill folder contains a `SKILL.md` file with:
- Skill name (from folder name)
- Description and purpose
- Usage guidelines
- Examples

---

### Skills JSON Format

VS Code skills use a JSON format:

```json
{
  "skills": [
    {
      "name": "testing",
      "description": "Testing best practices",
      "guidelines": [
        "Write tests first (TDD)",
        "Use descriptive test names",
        "Mock external dependencies"
      ]
    },
    {
      "name": "linting",
      "description": "Code linting rules",
      "guidelines": [
        "Run linter before commit",
        "Fix all warnings",
        "Configure ESLint for project"
      ]
    }
  ]
}
```

---

## How Skills Work

### Discovery Process

```
┌─────────────────────────────────────────────────────────┐
│  Skills Discovery                                       │
│  1. Check global Codex skills (~/.codex/skills)         │
│  2. Check global Claude skills (~/.claude/skills)       │
│  3. Check workspace Codex skills (.codex/skills)        │
│  4. Check workspace Claude skills (.claude/skills)      │
│  5. Check workspace VS Code skills (.vscode/skills.json)│
│  6. Check custom paths (if configured)                  │
│  7. Report discovered skills                            │
└─────────────────────────────────────────────────────────┘
```

### Skills Context Building

When skills are enabled:

```
Skills signals discovered in this workspace/environment:
- codex (~/.codex/skills): api-testing, database-migration, error-handling
- claude (.claude/skills): react-patterns, typescript-best-practices
- vscode (.vscode/skills.json): testing, linting

Use these skills as optional guidance only; preserve minimal-risk fixes.
```

---

## Examples

### List All Skills

```bash
# Basic list
errpilot skills list

# Output shows:
# - All skill sources
# - Which exist vs missing
# - Number of skills per source
# - Top skill names
```

---

### JSON Output for CI

```bash
# Get skills as JSON
errpilot skills list --json

# Example output:
[
  {
    "id": "codex-global",
    "platform": "codex",
    "kind": "dir",
    "path": "/Users/user/.codex/skills",
    "exists": true,
    "skillCount": 12,
    "skills": ["api-testing", "database-migration", "error-handling"]
  },
  {
    "id": "claude-workspace",
    "platform": "claude",
    "kind": "dir",
    "path": "/path/to/project/.claude/skills",
    "exists": false,
    "skillCount": 0,
    "skills": []
  }
]
```

---

### Verbose Output

```bash
# Detailed skill info
errpilot skills list --verbose

# Output includes:
# - Full skill descriptions
# - Guidelines from SKILL.md files
# - Source priorities
```

---

### Custom Skill Paths

```bash
# Add custom skill directories
errpilot skills list --custom-paths /path/to/skills /shared/team-skills
```

---

### Workspace Override

```bash
# Check skills for different workspace
errpilot skills list --workspace /path/to/other/project
```

---

## Example Output

### Standard List

```
  🧩 Skills Discovery Report
  ─────────────────────────────────────
  Workspace: /path/to/project
  
  Source: codex-global
  Platform: codex
  Path: /Users/user/.codex/skills
  Status: ✓ Exists
  Skills: 12
  - api-testing
  - database-migration
  - error-handling
  - authentication
  - deployment
  - monitoring
  - logging
  - caching
  - performance
  - security
  - testing
  - documentation
  
  Source: claude-workspace
  Platform: claude
  Path: /path/to/project/.claude/skills
  Status: ✓ Exists
  Skills: 5
  - react-patterns
  - typescript-best-practices
  - state-management
  - component-design
  - hooks-usage
  
  Source: vscode-workspace
  Platform: vscode
  Path: /path/to/project/.vscode/skills.json
  Status: ✓ Exists
  Skills: 3
  - testing
  - linting
  - build-optimization
  
  Summary:
  Total sources: 5
  Existing sources: 3
  Total skills: 20
```

---

### JSON Output

```json
{
  "workspace": "/path/to/project",
  "sources": [
    {
      "id": "codex-global",
      "platform": "codex",
      "kind": "dir",
      "path": "/Users/user/.codex/skills",
      "exists": true,
      "skillCount": 12,
      "skills": [
        "api-testing",
        "database-migration",
        "error-handling",
        "authentication",
        "deployment"
      ]
    },
    {
      "id": "claude-workspace",
      "platform": "claude",
      "kind": "dir",
      "path": "/path/to/project/.claude/skills",
      "exists": true,
      "skillCount": 5,
      "skills": [
        "react-patterns",
        "typescript-best-practices",
        "state-management",
        "component-design",
        "hooks-usage"
      ]
    },
    {
      "id": "vscode-workspace",
      "platform": "vscode",
      "kind": "json",
      "path": "/path/to/project/.vscode/skills.json",
      "exists": true,
      "skillCount": 3,
      "skills": [
        "testing",
        "linting",
        "build-optimization"
      ]
    }
  ],
  "summary": {
    "totalSources": 5,
    "existingSources": 3,
    "totalSkills": 20
  }
}
```

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `skillsEnabled` | Enable skills integration | `true` |
| `skillsEnvironment` | Skills environment selection (`auto`, `dev`, `prod`) | `auto` |
| `skillsCustomPaths` | Additional skill directories | `[]` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_SKILLS_ENABLED` | Enable/disable skills |
| `ERRPILOT_SKILLS_PATHS` | Colon-separated custom paths |

---

## Best Practices

### Organizing Skills

**Skill naming:**
- Use kebab-case: `api-testing`, `error-handling`
- Be descriptive but concise
- Group related skills in naming

**Example structure:**
```
skills/
├── testing/
│   ├── api-testing/
│   ├── unit-testing/
│   └── e2e-testing/
├── patterns/
│   ├── error-handling/
│   ├── logging/
│   └── caching/
└── domain/
    ├── authentication/
    ├── authorization/
    └── user-management/
```

---

### SKILL.md Template

```markdown
# Skill Name

## Description
Brief description of what this skill covers.

## When to Use
- Scenario 1
- Scenario 2

## Guidelines
1. First guideline
2. Second guideline
3. Third guideline

## Examples
```language
// Example code showing skill application
```

## Related Skills
- Related skill 1
- Related skill 2
```

---

### Team Skills

**Share skills across team:**
1. **Commit to workspace** — `.claude/skills/` or `.vscode/skills.json`
2. **Document skill creation** — Add to team onboarding
3. **Regular reviews** — Update skills as practices evolve

**Example workflow:**
```bash
# Create new skill
mkdir -p .claude/skills/new-pattern
cat > .claude/skills/new-pattern/SKILL.md << 'EOF'
# New Pattern

## Description
Description of the new pattern.

## Guidelines
1. Guideline 1
2. Guideline 2
EOF

# Commit to repo
git add .claude/skills/new-pattern
git commit -m "docs: add new-pattern skill"
git push
```

---

## Integration Patterns

### Skills in Analysis

Skills are automatically injected during analysis:

```
Skills signals discovered in this workspace/environment:
- codex (.codex/skills): error-handling, api-testing
- claude (.claude/skills): react-patterns

Use these skills as optional guidance only; preserve minimal-risk fixes.
```

---

### CI Skills Check

```yaml
# .github/workflows/skills-check.yml
jobs:
  skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Check Skills
        run: |
          npm install -g errpilot
          errpilot skills list --json > skills-report.json
      
      - name: Upload Report
        uses: actions/upload-artifact@v4
        with:
          name: skills-report
          path: skills-report.json
```

---

### Skills Audit Script

```bash
#!/bin/bash
# scripts/audit-skills.sh

echo "=== Skills Audit ==="
echo ""

# List all skills
errpilot skills list --verbose

# Count by platform
echo ""
echo "=== Skills by Platform ==="
errpilot skills list --json | jq '
  group_by(.platform) | 
  map({
    platform: .[0].platform,
    sources: length,
    total_skills: map(.skillCount) | add
  })
'
```

---

## Troubleshooting

### Skills Not Found

**Problem:** No skills discovered.

**Solutions:**
1. Check skill directories exist
2. Verify SKILL.md files present
3. Check workspace path is correct
4. Add custom paths if needed

---

### Invalid Skills JSON

**Problem:** VS Code skills.json fails to parse.

**Solutions:**
1. Validate JSON: `jq . .vscode/skills.json`
2. Check `skills` array exists
3. Ensure skill objects have `name` field

---

### Skills Not Injected

**Problem:** Skills not appearing in analysis context.

**Solutions:**
1. Check `skillsEnabled: true` in config
2. Verify skill sources exist
3. Run `errpilot skills list` to confirm discovery

---

## VS Code Extension

### Features

- **Skills panel** — View discovered skills
- **Custom path settings** — Configure additional skill directories
- **Skills context** — Shows in analysis panel

### Settings

```json
{
  "errpilot.skillsEnabled": true,
  "errpilot.skillsEnvironment": "auto",
  "errpilot.skillsCustomPaths": ["/path/to/skills"],
  "errpilot.skillsShowInPanel": true
}
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot analyze`](analyze.md) | Analyze with skills context |
| [`errpilot fix`](fix.md) | Fix with skills guidance |
| [`errpilot memory`](memory.md) | Team knowledge memory |

---

## Resources

- [Codex Skills Documentation](https://github.com/continuedev/codex)
- [Claude Skills Guide](https://docs.anthropic.com/claude/docs/skills)
- [VS Code Skills Extension](https://marketplace.visualstudio.com/items?itemName=skills)

---

<div align="center">

**Ready to leverage skills?** [Create your first skill](#skillmd-template) 🚀

</div>
