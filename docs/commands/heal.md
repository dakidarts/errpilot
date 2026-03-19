# heal

Run iterative self-healing patch loops with rollback between attempts.

## Usage

```bash
errpilot heal <logFile> --validate "npm test" --max-attempts 3
```

## Notes

- Internally runs `fix --self-heal`.
- Applies candidate diff, runs validation command, rolls back on failure, retries until success or cap.
