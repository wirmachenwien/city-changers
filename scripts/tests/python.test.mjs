import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolvePython } from '../lib/python.mjs';

test('resolvePython prefers local .venv unless VIRTUAL_ENV is already active', () => {
  const root = mkdtempSync(join(tmpdir(), 'resolve-python-'));
  try {
    assert.equal(resolvePython({}, root), 'python3');

    const venvPython = join(root, '.venv', 'bin', 'python3');
    mkdirSync(join(root, '.venv', 'bin'), { recursive: true });
    writeFileSync(venvPython, '');

    assert.equal(resolvePython({}, root), venvPython);
    assert.equal(resolvePython({ VIRTUAL_ENV: '/some/other/venv' }, root), 'python3');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
