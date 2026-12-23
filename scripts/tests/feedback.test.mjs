// Build first: pnpm run build && node --test scripts/tests/feedback.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { feedbackForms, feedbackUrl } from '../../src/lib/feedback.ts';
import { initFeedback } from '../../src/scripts/feedback.ts';
import { chapterUrlSlug } from '../../src/lib/chapter-slug.ts';
import { smartQuotes } from '../../src/lib/smart-quotes.ts';
import { defaultLang } from '../../handbook.config.ts';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

function frontmatterTitle(path) {
  return read(path).match(/^title:\s*(.+)$/m)[1].replace(/^["'](.*)["']$/, '$1');
}

function loadPage(distPath) {
  return parseHTML(read(`dist/${distPath}`)).document;
}

function homePath(lang) {
  return lang === defaultLang ? 'index.html' : `${lang}/index.html`;
}

function bookPath(lang, slug) {
  const folder = lang === defaultLang ? 'book' : `book/${lang}`;
  return `${folder}/${slug}.html`;
}

function chapterMeta(lang, chapter) {
  const title = frontmatterTitle(`src/content/book/${lang}/${chapter}.mdx`);
  return {
    title: smartQuotes(title, lang),
    path: bookPath(lang, chapterUrlSlug(chapter, title)),
  };
}

function assertFeedbackLink(link, expectedUrl, expectedTitle) {
  assert.ok(link, 'feedback link exists');
  assert.ok(link.querySelector('svg.icon'), 'feedback link includes its icon');
  assert.equal(link.textContent.trim(), 'Feedback geben');
  const url = new URL(link.getAttribute('href'));
  assert.equal(`${url.origin}${url.pathname}`, feedbackForms.de.url);
  assert.equal(url.searchParams.get('page_url'), expectedUrl);
  assert.equal(url.searchParams.get('page_title'), expectedTitle);
  assert.equal(url.searchParams.get('source'), 'toolbox');
}

test('feedback is opt-in per language, with both German editions enabled', () => {
  assert.deepEqual(Object.keys(feedbackForms), ['de', 'de-x-einfach']);
  assert.equal(feedbackForms.de.url, 'https://forms.wirmachen.wien/form/8HLD4Ai1');
  assert.equal(feedbackForms['de-x-einfach'].url, feedbackForms.de.url);
  assert.equal(feedbackForms.en, undefined);
  assert.equal(feedbackForms.sl, undefined);
});

test('hidden fields preserve URLs, Unicode titles and the toolbox source', () => {
  const page = 'https://toolbox.wirmachen.wien/book/de/02.html?query=Straße&test=1#ideen';
  const title = 'Straßen & Plätze: „Ideen“';
  const url = new URL(feedbackUrl(feedbackForms.de.url, page, title));
  assert.equal(url.searchParams.get('page_url'), page);
  assert.equal(url.searchParams.get('page_title'), title);
  assert.equal(url.searchParams.get('source'), 'toolbox');
});

test('form loads immediately, once per page, using canonical page_url without query or fragment', () => {
  const { document, window } = parseHTML('<html><body></body></html>');
  const previous = { document: globalThis.document, window: globalThis.window };
  globalThis.document = document;
  globalThis.window = window;
  window.location = {
    href: 'https://toolbox.wirmachen.wien/de/?utm_source=test#ideen',
    origin: 'https://toolbox.wirmachen.wien',
    pathname: '/de/',
  };
  const canonicalUrl = 'https://toolbox.wirmachen.wien/de/';
  const markup = `<div data-feedback><div data-feedback-embed data-form-url="${feedbackForms.de.url}" data-page-url="${canonicalUrl}" data-page-title="Straßen &amp; Plätze" data-form-title="Feedback geben"></div></div>`;
  try {
    for (let page = 0; page < 2; page++) {
      document.body.innerHTML = markup;
      initFeedback();
      initFeedback();
      const frame = document.querySelector('iframe');
      assert.equal(frame.title, 'Feedback geben');
      const url = new URL(frame.src);
      assert.equal(url.searchParams.get('page_url'), canonicalUrl);
      assert.equal(url.searchParams.get('page_title'), 'Straßen & Plätze');
      assert.equal(url.searchParams.get('source'), 'toolbox');
      assert.equal(url.searchParams.get('type'), 'standard');
      assert.equal(document.querySelectorAll('iframe').length, 1);
    }

    document.body.innerHTML = `<div data-feedback><div data-feedback-embed data-form-url="${feedbackForms.de.url}" data-page-title="Straßen &amp; Plätze" data-form-title="Feedback geben"></div></div>`;
    initFeedback();
    const fallbackUrl = new URL(document.querySelector('iframe').src);
    assert.equal(fallbackUrl.searchParams.get('page_url'), `${window.location.origin}${window.location.pathname}`);
    assert.equal(fallbackUrl.searchParams.get('page_title'), 'Straßen & Plätze');
    assert.equal(fallbackUrl.searchParams.get('source'), 'toolbox');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

for (const lang of ['de', 'de-x-einfach']) {
  test(`${lang}: rendered homepage embed and feedback links use canonical page URL and title`, () => {
    const document = loadPage(homePath(lang));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    const sourceLang = lang === 'de-x-einfach' ? 'de-x-einfach' : 'de';
    const expectedTitle = smartQuotes(frontmatterTitle(`src/content/pages/${sourceLang}/index.mdx`), lang);
    assert.ok(expectedTitle && expectedTitle !== 'index');

    const feedback = document.querySelector('.feedback[data-feedback]');
    assert.ok(feedback, 'homepage embed container exists');
    assert.ok(feedback.classList.contains('feedback') && feedback.classList.contains('shape'));
    assert.equal(feedback.querySelectorAll('a').length, 0);

    const embed = feedback.querySelector('[data-feedback-embed]');
    assert.equal(embed.getAttribute('data-form-url'), feedbackForms[lang].url);
    assert.equal(embed.getAttribute('data-page-url'), canonicalHref);
    assert.equal(embed.getAttribute('data-page-title'), expectedTitle);
    assert.equal(embed.getAttribute('data-form-title'), 'Feedback geben');

    assert.equal(document.querySelectorAll('main a.feedback-link').length, 0);
    assertFeedbackLink(document.querySelector('.site-footer a.feedback-link'), canonicalHref, expectedTitle);
    assertFeedbackLink(document.querySelector('.side-nav .nav-feedback a.feedback-link'), canonicalHref, expectedTitle);
    assertFeedbackLink(document.querySelector('.drawer .nav-feedback a.feedback-link'), canonicalHref, expectedTitle);

    const sideSection = document.querySelector('.side-nav > .nav-section');
    const chapters = sideSection.querySelector('.nav-list--chapters');
    const sideFeedback = sideSection.querySelector('.nav-feedback');
    const sideLanguage = sideSection.querySelector('.nav-language');
    assert.ok(chapters.compareDocumentPosition(sideFeedback) & 4, 'sidebar feedback follows chapters');
    assert.ok(sideFeedback.compareDocumentPosition(sideLanguage) & 4, 'sidebar feedback precedes language picker');
  });

  test(`${lang}: rendered chapter feedback links include chapter title and appear after prose`, () => {
    const chapter = chapterMeta(lang, '02');
    assert.ok(chapter.title && chapter.title !== '02');
    const document = loadPage(chapter.path);
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');

    assert.equal(document.querySelectorAll('.feedback[data-feedback]').length, 0);
    const prose = document.querySelector('main .prose');
    const mainLink = document.querySelector('main a.feedback-link');
    assert.ok(prose.compareDocumentPosition(mainLink) & 4, 'chapter link appears after prose');
    assertFeedbackLink(mainLink, canonicalHref, chapter.title);
    assertFeedbackLink(document.querySelector('.site-footer a.feedback-link'), canonicalHref, chapter.title);
    assertFeedbackLink(document.querySelector('.side-nav .nav-feedback a.feedback-link'), canonicalHref, chapter.title);
    assertFeedbackLink(document.querySelector('.drawer .nav-feedback a.feedback-link'), canonicalHref, chapter.title);
  });

  test(`${lang}: rendered contents page omits chapter-end link while keeping footer, sidebar, and drawer links`, () => {
    const document = loadPage(bookPath(lang, 'contents'));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    const expectedTitle = document.querySelector('h1').textContent.trim();
    assert.ok(expectedTitle && expectedTitle !== 'contents');

    assert.equal(document.querySelectorAll('.feedback[data-feedback]').length, 0);
    assert.equal(document.querySelectorAll('main a.feedback-link').length, 0);
    assertFeedbackLink(document.querySelector('.site-footer a.feedback-link'), canonicalHref, expectedTitle);
    assertFeedbackLink(document.querySelector('.side-nav .nav-feedback a.feedback-link'), canonicalHref, expectedTitle);
    assertFeedbackLink(document.querySelector('.drawer .nav-feedback a.feedback-link'), canonicalHref, expectedTitle);
  });
}

for (const lang of ['en', 'sl']) {
  test(`${lang}: rendered homepage and chapter omit all feedback embeds and links`, () => {
    const chapter = chapterMeta(lang, '02');
    for (const path of [homePath(lang), chapter.path]) {
      const document = loadPage(path);
      assert.equal(document.querySelectorAll('a.feedback-link').length, 0, `${path}: no feedback links`);
      assert.equal(document.querySelectorAll('.nav-feedback').length, 0, `${path}: no nav feedback wrapper`);
      assert.equal(document.querySelectorAll('.feedback[data-feedback]').length, 0, `${path}: no feedback container`);
      assert.equal(document.querySelectorAll('[data-feedback-embed]').length, 0, `${path}: no feedback embed`);
    }
  });
}
