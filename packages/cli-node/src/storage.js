/**
 * Owner-only JSON persistence for CLI state files.
 *
 * History stores contain error text, file paths, and fix snippets. Write them
 * with 0600 files inside 0700 directories so a loose umask or shared home
 * directory cannot expose them.
 */
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function writePrivateJson(file, value) {
  const directory = path.dirname(file);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(directory, 0o700);
    chmodSync(file, 0o600);
  } catch {
    // Best effort on platforms/filesystems without POSIX modes.
  }
}
