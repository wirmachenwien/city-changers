#!/usr/bin/env node
// Run Astro CLI with telemetry disabled so local/sandboxed builds never write
// global preference files outside the repository.
process.env.ASTRO_TELEMETRY_DISABLED ??= '1';

await import(new URL('./bin/astro.mjs', import.meta.resolve('astro/package.json')).href);
