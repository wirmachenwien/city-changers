// Resolve the Python 3 executable for Node wrappers: honor an active
// virtualenv, otherwise prefer the repository's local .venv before PATH.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export function resolvePython(env = process.env, root = process.cwd()) {
  if (env.VIRTUAL_ENV) return 'python3';
  for (const candidate of [
    join(root, '.venv', 'bin', 'python3'),
    join(root, '.venv', 'Scripts', 'python.exe'),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return 'python3';
}
