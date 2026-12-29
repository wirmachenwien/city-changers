// @ts-check
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import devSearch from './scripts/lib/dev-search.mjs';
import audioSite from './scripts/lib/audio-site.mjs';
import { unified } from '@astrojs/markdown-remark';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { remarkBackslashMath } from './src/lib/remark-backslash-math.mjs';
import remarkAudioBlocks from './src/lib/remark-audio-blocks.mjs';
import remarkComponentLanguage from './src/lib/remark-component-language.mjs';
import rehypeColorPebbles from './src/lib/rehype-color-pebbles.mjs';
import rehypeBrandDownloads from './src/lib/rehype-brand-downloads.mjs';
import { smartQuotesRehypePlugin } from './src/lib/satteri-smart-quotes.ts';
import { rehypeDrawnContainers } from './src/lib/rehype-drawn-containers.mjs';
import { chapterUrlSlug } from './src/lib/chapter-slug.ts';
import { site, base, defaultLang, languages } from './handbook.config.ts';

/** @typedef {{ file: string, web?: boolean }} Chapter */
/** @typedef {{ chapters?: Chapter[] }} Work */

const root = dirname(fileURLToPath(import.meta.url));
// Direct Astro invocations must not silently use an outdated palette either.
const colorSource = readFileSync(join(root, 'design/colors.json'));
const colorOutput = JSON.parse(readFileSync(join(root, 'src/data/colors.generated.json'), 'utf8'));
if (colorOutput.registrySha256 !== createHash('sha256').update(colorSource).digest('hex')) {
  throw new Error('Generated colors are outdated; run pnpm run colors:generate');
}
const readJson = (/** @type {string} */ path) =>
  JSON.parse(readFileSync(join(root, path), 'utf8'));

const works = /** @type {Record<string, Work>} */ (readJson('src/data/works.json'));

/** Frontmatter title of a book chapter (mirrors the content collection). */
function mdxTitle(/** @type {string} */ lang, /** @type {string} */ file) {
  const text = readFileSync(join(root, `src/content/book/${lang}/${file}.mdx`), 'utf8');
  const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const title = frontmatter.match(/^title:\s*(.+)$/m)?.[1]?.trim().replace(/^["'](.*)["']$/, '$1');
  if (!title) throw new Error(`astro.config: missing frontmatter title in src/content/book/${lang}/${file}.mdx`);
  return title;
}

/** URL slug of a web chapter (contents is virtual; label lives in nav.json). */
function chapterSlug(/** @type {string} */ lang, /** @type {string} */ file) {
  if (file === 'contents') return 'contents';
  return chapterUrlSlug(file, mdxTitle(lang, file));
}

// Legacy numbered URLs (/book/01.html, /book/de/01.html, ...) redirect to the
// title-slug URLs, and the default language stays canonical at the root
// (/book/en/<slug> -> /book/<slug>). Single hop: prefixed legacy URLs point
// straight at the new unprefixed target.
/** @type {Record<string, string>} */
const bookRedirects = {};
// Keep published title URLs reachable when English or its translations change.
/** @type {Record<string, Record<string, string[]>>} */
const formerChapterSlugs = {
  en: { '04': ['04-mobilisation-and-strategies-for-change'] },
  de: {
    '02': ['02-superblocks-starten'],
    '04': ['04-mobilisierung-und-strategien-des-wandels'],
  },
  sl: {
    '02': ['02-kako-zaceti-s-superbloki'],
    '04': ['04-mobilizacija-in-strategije-sprememb', '04-organiziranje-in-strategije-sprememb'],
    '05': ['05-spremljanje-pokazimo-ucinek'],
  },
};
for (const lang of languages) {
  const prefix = lang === defaultLang ? '' : `/${lang}`;
  for (const chapter of works[lang]?.chapters ?? []) {
    if (chapter.web === false) continue;
    const slug = chapterSlug(lang, chapter.file);
    for (const formerSlug of formerChapterSlugs[lang]?.[chapter.file] ?? []) {
      bookRedirects[`/book${prefix}/${formerSlug}`] = `/book${prefix}/${slug}`;
      if (lang === defaultLang) {
        bookRedirects[`/book/${defaultLang}/${formerSlug}`] = `/book/${slug}`;
      }
    }
    if (slug !== chapter.file) {
      bookRedirects[`/book${prefix}/${chapter.file}`] = `/book${prefix}/${slug}`;
    }
    if (lang === defaultLang) {
      bookRedirects[`/book/${defaultLang}/${chapter.file}`] = `/book/${slug}`;
      bookRedirects[`/book/${defaultLang}/${slug}`] = `/book/${slug}`;
    }
  }
}

export default defineConfig({
  site,
  base,
  output: 'static',
  build: {
    // Keep the historic URL scheme: about.astro -> about.html,
    // book/01-slug -> book/01-slug.html (no trailing-slash directories).
    format: 'file',
  },
  // The default language is canonical at the root (/ and /book/), but the
  // prefixed form should still resolve and redirect consistently. Legacy
  // numbered chapter URLs keep working via redirects after the
  // title-slug migration.
  redirects: {
    [`/${defaultLang}`]: '/',
    [`/${defaultLang}/search`]: '/search',
    [`/book/${defaultLang}`]: '/book',
    ...bookRedirects,
  },
  integrations: [mdx(), devSearch(), audioSite()],
  markdown: {
    // Render-time typographic quotes: source keeps straight `"` / `'`,
    // output gets „ “ (de/sl) or “ ” (en) per frontmatter `lang`.
    // MDX inherits this processor (extendMarkdownConfig defaults to true).
    // Sätteri's built-in English quotes stay off so the plugin below has
    // straight quotes left to localise; dashes/ellipses are untouched.
    processor: unified({
      gfm: true,
      smartypants: false,
      remarkPlugins: [remarkAudioBlocks, remarkComponentLanguage, remarkBackslashMath, remarkMath],
      rehypePlugins: [rehypeKatex, smartQuotesRehypePlugin(defaultLang), [rehypeColorPebbles, { brandOnly: true }], rehypeBrandDownloads, rehypeDrawnContainers],
    }),
  },
});
