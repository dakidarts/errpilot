# Runtime Monitoring Guide

This guide shows a practical production-style monitoring loop using ErrPilot runtime commands.

## Recommended Flow

1. Start ingestion with `errpilot pilot start`.
2. Use `errpilot tail` to inspect latest failures.
3. Run `errpilot explain` for root-cause guidance.
4. Use `errpilot timeline <incidentId>` for spike and blast-radius context.
5. Export findings with `errpilot share <incidentId>`.
6. Apply guarded fixes with `errpilot heal` or `errpilot patch preview`.

## Minimal Setup

```bash
# Start pilot in current workspace
errpilot pilot start

# Watch latest incidents
errpilot tail --limit 20

# Explain latest event
errpilot explain
```

## CI and Alerting Tips

- Use `errpilot ci-check` in CI to fail on recurring incident patterns.
- Use `errpilot telemetry --section summary` to monitor delivery health.
- Use `errpilot incident-stats --section summary` to monitor incident pipeline reliability.

## Related Commands

- [`errpilot pilot`](../commands/pilot.md)
- [`errpilot attach`](../commands/attach.md)
- [`errpilot tail`](../commands/tail.md)
- [`errpilot explain`](../commands/explain.md)
- [`errpilot timeline`](../commands/timeline.md)
- [`errpilot share`](../commands/share.md)
- [`errpilot incident-stats`](../commands/incident-stats.md)
