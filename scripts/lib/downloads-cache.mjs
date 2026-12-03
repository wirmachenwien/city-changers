// Shared cache helpers for scripts/bin/build-downloads.mjs and src/lib/downloads.ts.
// The fingerprint covers every input the PDF/EPUB builders read plus a
// caller-supplied toolchain description. A restored cache is only used when
// each expected file still has the right magic bytes, size and SHA-256.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { resolvePython } from './python.mjs';

export const CACHE_VERSION = 1;
export const DOWNLOAD_CACHE_DIR = 'design/.cache/downloads';

// Everything the PDF/EPUB builders read. Tests and unrelated website code are
// excluded so prose-only changes still reuse an existing export.
export const DOWNLOAD_INPUTS = [
  'src/content/book',
  'src/content/pages',
  'src/data',
  'src/assets',
  'src/styles',
  'scripts/handbook',
  'scripts/bin/build-pdf.py',
  'scripts/bin/build-epub.py',
  'scripts/bin/build-downloads.mjs',
  'scripts/bin/drawn-paths.mjs',
  'scripts/bin/render-math.mjs',
  'scripts/lib/downloads-cache.mjs',
  'scripts/lib/python.mjs',
  'design/elements',
  'design/colors.json',
  'handbook.config.ts',
  'package-lock.json',
  'requirements.txt',
  'design/requirements.txt',
];

export function* walk(path) {
  if (!existsSync(path)) return;
  if (statSync(path).isFile()) {
    yield path;
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name === '__pycache__') continue;
    yield* walk(join(path, entry.name));
  }
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function cacheFingerprint(inputs, toolchain = '') {
  const hash = createHash('sha256');
  hash.update(`downloads-v${CACHE_VERSION}\0`);
  for (const input of inputs) {
    for (const file of [...walk(input)].sort()) {
      hash.update(relative('.', file).split(sep).join('/'));
      hash.update('\0');
      hash.update(readFileSync(file));
      hash.update('\0');
    }
  }
  hash.update(toolchain);
  return hash.digest('hex');
}

function magic(path, length = 4) {
  const fd = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, 0);
    return buffer;
  } finally {
    closeSync(fd);
  }
}

export function validCached(path, kind) {
  if (!existsSync(path) || statSync(path).size < 1024) return false;
  const head = magic(path, 16);
  if (kind === 'pdf') return head.subarray(0, 4).toString() === '%PDF';
  if (kind === 'epub') return head.subarray(0, 2).toString() === 'PK';
  if (kind === 'html') return head.toString().toLowerCase().startsWith('<!doctype html');
  return false;
}

/** @returns {string} */
export function toolchainFingerprint() {
  const script = [
    'import sys, importlib.metadata as m',
    'print(sys.version)',
    'for d in sorted(m.distributions(), key=lambda d: (d.metadata["Name"] or "").lower()):',
    '    print(d.metadata["Name"], d.version)',
  ].join('\n');
  const python = spawnSync(resolvePython(), ['-c', script], { encoding: 'utf8' });
  const details = python.status === 0
    ? python.stdout
    : `python unavailable: ${python.error?.message || python.stderr || 'unknown error'}`;
  return `${process.version}\n${details}`;
}

/** @returns {string} */
export function downloadCacheRoot() {
  return join(DOWNLOAD_CACHE_DIR, cacheFingerprint(DOWNLOAD_INPUTS, toolchainFingerprint()));
}
