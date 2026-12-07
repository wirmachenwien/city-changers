#!/usr/bin/env node
// Post-build fix for GitHub Pages hosting: Astro's file format flattens
// `<lang>/index` routes to `<lang>.html`; move those back to directory
// indexes so /de/, /sl/, /<default>/ redirects, /book/,
// /book/<lang>/ and /book/<default>/ redirects resolve.
// (The sitemap needs no fixups: src/pages/sitemap.xml.ts already emits
// canonical URLs.)
import { mkdirSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { languages } from '../../handbook.config.ts';
import { DIST_DIR } from '../lib/paths.mjs';

const INDEX_MOVES = [
  // Language homes: <lang>.html -> <lang>/index.html, including the
  // default-language prefixed redirect emitted by astro.config.mjs.
  ...languages.map((lang) => [`${lang}.html`, `${lang}/index.html`]),
  // Book landings: book.html -> book/index.html, same per language.
  ['book.html', 'book/index.html'],
  ...languages.map((lang) => [`book/${lang}.html`, `book/${lang}/index.html`]),
];

/** Move flattened `<lang>.html` and `book*.html` files back to directory indexes. */
export function fixDist(distDir = DIST_DIR, { quiet = false } = {}) {
  for (const [from, to] of INDEX_MOVES) {
    const src = path.join(distDir, from);
    const dest = path.join(distDir, to);
    if (existsSync(src)) {
      mkdirSync(path.dirname(dest), { recursive: true });
      renameSync(src, dest);
      if (!quiet) console.log(`moved ${from} -> ${to}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fixDist();
}
