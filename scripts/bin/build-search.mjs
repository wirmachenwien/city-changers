#!/usr/bin/env node
// Pagefind search index builder aligned with build-downloads.mjs:
// - `pnpm run build` calls this with `--dist` after `astro build` and `fix-dist.mjs`,
//   indexing `dist/` directly into `dist/pagefind/`.
// - `pnpm run build:search` (no `--dist`) builds an isolated Astro HTML snapshot in a
//   temporary directory and writes only `dist/pagefind/`, leaving `dist/downloads/`
//   and other existing `dist/` outputs intact so search can be built or refreshed
//   for dev without a full download build.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST_DIR } from '../lib/paths.mjs';
import { fixDist } from './fix-dist.mjs';

const FROM_DIST = process.argv.includes('--dist');
const ROOT = resolve('.');
const OUT_DIR = join(ROOT, DIST_DIR, 'pagefind');
const STAGING_DIR = join(ROOT, DIST_DIR, `pagefind.tmp-${process.pid}`);

const astroCli = fileURLToPath(new URL('./bin/astro.mjs', import.meta.resolve('astro/package.json')));
const pagefindCli = fileURLToPath(new URL('./runner/bin.cjs', import.meta.resolve('pagefind')));

let siteDir = join(ROOT, DIST_DIR);
let tempRoot = null;

try {
  if (FROM_DIST) {
    if (!existsSync(siteDir)) {
      console.error(`build:search: ${DIST_DIR}/ missing; run astro build first or run pnpm run build:search`);
      process.exit(1);
    }
  } else {
    tempRoot = mkdtempSync(join(tmpdir(), 'city-changers-search-'));
    siteDir = join(tempRoot, 'site');
    execFileSync(process.execPath, [astroCli, 'build', '--root', ROOT, '--outDir', siteDir], {
      cwd: ROOT,
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' },
      stdio: 'inherit',
    });
    fixDist(siteDir, { quiet: true });
  }

  mkdirSync(join(ROOT, DIST_DIR), { recursive: true });
  rmSync(STAGING_DIR, { recursive: true, force: true });
  execFileSync(
    process.execPath,
    [pagefindCli, '--site', siteDir, '--output-path', STAGING_DIR, '--root-selector', 'main[data-pagefind-body]'],
    { cwd: ROOT, stdio: 'inherit' },
  );
  rmSync(OUT_DIR, { recursive: true, force: true });
  renameSync(STAGING_DIR, OUT_DIR);
} finally {
  rmSync(STAGING_DIR, { recursive: true, force: true });
  if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
}
