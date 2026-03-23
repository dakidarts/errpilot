# Eval Best Practices

Use this checklist to keep `errpilot eval` results stable, useful, and comparable over time.

## Corpus Design

- Keep a balanced mix of languages and frameworks you actually run in production.
- Include real recurring failures, not only synthetic examples.
- Store expected severity and expected fix intent per case.
- Add regression cases for every postmortem-worthy incident.

## Variant Strategy

- Always keep one baseline variant for comparison.
- Compare only one major variable at a time (model or prompt profile).
- Run at least one quick profile in PRs and one deep profile on main/nightly.

## Quality Gates

- Track pass rate and confidence together; do not optimize one in isolation.
- Fail CI when pass rate drops beyond a fixed tolerance.
- Review low-confidence passing cases manually to catch brittle wins.

## Reproducibility

- Pin corpus files in git and version report artifacts.
- Keep provider/model identifiers explicit in reports.
- Record environment mode (`dev` or `prod`) consistently across runs.

## Example CI Pattern

```bash
# Quick gate in PR
errpilot eval run --corpus fixtures/eval/corpus.json --profile quick --json

# Deep benchmark in nightly/main
errpilot eval run --corpus fixtures/eval/corpus.json --profile deep --json
```

## Related Commands

- [`errpilot eval`](../commands/eval.md)
- [`errpilot confidence`](../commands/confidence.md)
- [`errpilot ci-check`](../commands/ci-check.md)
- [CI Integration](ci-integration.md)
