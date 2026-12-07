// Build first: pnpm run build && node --test scripts/tests/meta.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { defaultLang, languages, site } from '../../handbook.config.ts';
import { extractMetaDescription, formatPageTitles, ogAlternateLocales, ogLocale } from '../../src/lib/meta.ts';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const WORKS = JSON.parse(read('src/data/works.json'));

test('formatPageTitles avoids redundant Project – Project titles on frontpages', () => {
  assert.deepEqual(
    formatPageTitles('Toolbox für City Changer', 'Toolbox für City Changer', ' – '),
    { fullTitle: 'Toolbox für City Changer', ogTitle: 'Toolbox für City Changer' },
  );
  assert.deepEqual(
    formatPageTitles('1. Why this toolbox?', 'Toolbox for City Changers', ' – '),
    { fullTitle: '1. Why this toolbox? – Toolbox for City Changers', ogTitle: '1. Why this toolbox?' },
  );
});

test('ogLocale and ogAlternateLocales map handbook languages cleanly without duplicates', () => {
  assert.equal(ogLocale('en'), 'en_GB');
  assert.equal(ogLocale('de'), 'de_AT');
  assert.equal(ogLocale('de-x-einfach'), 'de_AT');
  assert.equal(ogLocale('sl'), 'sl_SI');
  assert.deepEqual(ogAlternateLocales('en', languages), ['de_AT', 'sl_SI']);
  assert.deepEqual(ogAlternateLocales('de', languages), ['en_GB', 'sl_SI']);
  assert.deepEqual(ogAlternateLocales('de-x-einfach', languages), ['en_GB', 'sl_SI']);
});

test('extractMetaDescription pulls first prose paragraph and strips markdown/JSX', () => {
  const mdx = `---
title: Test
---
{/* Editorial note */}
# 1. Heading

<MascotBox title="Note">Skip component blocks.</MascotBox>

> Skip quote.

First paragraph with [a link](https://example.org), *emphasis*, and <DefinitionTerm term="superblock">superblocks</DefinitionTerm><Footnote text="Note" /> for local neighbourhood groups. Second sentence adds extra detail that exceeds the maximum length.
`;
  const excerpt = extractMetaDescription(mdx, 130);
  assert.equal(excerpt, 'First paragraph with a link, emphasis, and superblocks for local neighbourhood groups.');
  assert.equal(extractMetaDescription(mdx, 70), 'First paragraph with a link, emphasis, and superblocks for local…');
});

for (const lang of languages) {
  test(`${lang}: rendered frontpage has non-redundant title and website Open Graph metadata`, () => {
    const home = lang === defaultLang ? 'index.html' : `${lang}/index.html`;
    const { document } = parseHTML(read(`dist/${home}`));
    const workTitle = WORKS[lang].title;
    const expectedLocale = ogLocale(lang);

    assert.equal(document.querySelector('title').textContent, workTitle);
    assert.equal(document.querySelector('meta[property="og:site_name"]').getAttribute('content'), workTitle);
    assert.equal(document.querySelector('meta[property="og:title"]').getAttribute('content'), workTitle);
    assert.equal(document.querySelector('meta[property="og:type"]').getAttribute('content'), 'website');
    assert.equal(document.querySelector('meta[property="og:locale"]').getAttribute('content'), expectedLocale);
    assert.deepEqual(
      [...document.querySelectorAll('meta[property="og:locale:alternate"]')].map((node) => node.getAttribute('content')),
      ogAlternateLocales(lang, languages),
    );
    assert.equal(document.querySelector('meta[property="og:image:alt"]').getAttribute('content'), 'Toolbox for City Changers');
    assert.equal(document.querySelector('meta[name="twitter:card"]').getAttribute('content'), 'summary_large_image');
  });

  test(`${lang}: rendered book chapter has article OG tags, separate site_name, and chapter description`, () => {
    const folder = lang === defaultLang ? 'book' : `book/${lang}`;
    const slug = lang === 'en' ? '02-the-power-of-superblocks'
      : lang === 'sl' ? '02-moc-superblokov'
      : '02-die-kraft-der-superblocks';
    const { document } = parseHTML(read(`dist/${folder}/${slug}.html`));
    const workTitle = WORKS[lang].title;
    const chapterTitle = document.querySelector('h1').textContent.trim();
    const description = document.querySelector('meta[name="description"]').getAttribute('content');

    assert.equal(document.querySelector('title').textContent, `${chapterTitle} – ${workTitle}`);
    assert.equal(document.querySelector('meta[property="og:title"]').getAttribute('content'), chapterTitle);
    assert.equal(document.querySelector('meta[property="og:site_name"]').getAttribute('content'), workTitle);
    assert.equal(document.querySelector('meta[property="og:type"]').getAttribute('content'), 'article');
    assert.equal(document.querySelector('meta[property="og:description"]').getAttribute('content'), description);
    assert.notEqual(description, WORKS[lang].description);
    assert.ok(description.length >= 80 && description.length <= 165);
  });

  test(`${lang}: book redirect stub uses absolute hreflang URLs and noindex`, () => {
    const rel = lang === defaultLang ? 'book/index.html' : `book/${lang}/index.html`;
    const { document } = parseHTML(read(`dist/${rel}`));
    assert.equal(document.querySelector('meta[name="robots"]').getAttribute('content'), 'noindex');
    const hreflangs = [...document.querySelectorAll('link[rel="alternate"][hreflang]')];
    assert.equal(hreflangs.length, languages.length + 1);
    for (const link of hreflangs) {
      assert.ok(link.getAttribute('href').startsWith(`${site}/`), link.getAttribute('href'));
    }
  });
}

test('404 page omits canonical and Open Graph metadata', () => {
  const { document } = parseHTML(read('dist/404.html'));
  assert.equal(document.querySelector('meta[name="robots"]').getAttribute('content'), 'noindex');
  assert.equal(document.querySelector('link[rel="canonical"]'), null);
  assert.equal(document.querySelector('meta[property^="og:"]'), null);
  assert.equal(document.querySelector('meta[name="twitter:card"]'), null);
});

test('search, contents, and brand pages use appropriate og:type', () => {
  assert.equal(
    parseHTML(read('dist/search.html')).document.querySelector('meta[property="og:type"]').getAttribute('content'),
    'website',
  );
  assert.equal(
    parseHTML(read('dist/book/contents.html')).document.querySelector('meta[property="og:type"]').getAttribute('content'),
    'website',
  );
  assert.equal(
    parseHTML(read('dist/brand.html')).document.querySelector('meta[property="og:type"]').getAttribute('content'),
    'article',
  );
});
