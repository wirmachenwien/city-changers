// Build first: pnpm run build && node --test scripts/tests/feedback.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { feedbackForms, feedbackUrl } from '../../src/lib/feedback.ts';
import { initFeedback } from '../../src/scripts/feedback.ts';
import { chapterUrlSlug } from '../../src/lib/chapter-slug.ts';
import { smartQuotes } from '../../src/lib/smart-quotes.ts';
import { defaultLang, languages } from '../../handbook.config.ts';
import { pageUrl, bookUrl } from '../../src/lib/site.ts';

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
  const url = new URL(link.getAttribute('href'), expectedUrl);
  assert.equal(url.origin, new URL(expectedUrl).origin);
  assert.ok(url.pathname.endsWith(`/book/${link.ownerDocument.documentElement.lang}/feedback.html`));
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

    // A chapter-end shortcut carries the original page through the feedback chapter.
    const source = 'https://toolbox.wirmachen.wien/book/de/glossary.html';
    const incoming = new URL(feedbackUrl('https://toolbox.wirmachen.wien/book/de/feedback.html', source, 'Forged title'));
    incoming.searchParams.set('page_excerpt', '  Eine\n Idee   ' + 'ä'.repeat(250));
    window.location.href = incoming.href;
    document.body.innerHTML = markup;
    const sources = JSON.stringify([{ url: source, title: '7. Glossar', passage: true }]);
    document.querySelector('[data-feedback-embed]').dataset.sources = sources;
    initFeedback();
    const fromChapter = new URL(document.querySelector('iframe').src);
    assert.equal(fromChapter.searchParams.get('page_url'), source);
    assert.equal(fromChapter.searchParams.get('page_title'), '7. Glossar');
    assert.equal(fromChapter.searchParams.get('page_excerpt'), 'Eine Idee ' + 'ä'.repeat(190));
    for (const invalid of [source.replace('/de/', '/de-x-einfach/'), source + '?other=1', source.replace('glossary', 'unknown')]) {
      incoming.searchParams.set('page_url', invalid);
      window.location.href = incoming.href;
      document.body.innerHTML = markup;
      document.querySelector('[data-feedback-embed]').dataset.sources = sources;
      initFeedback();
      const params = new URL(document.querySelector('iframe').src).searchParams;
      assert.equal(params.get('page_url'), canonicalUrl);
      assert.equal(params.get('page_title'), 'Straßen & Plätze');
      assert.equal(params.has('page_excerpt'), false);
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

for (const lang of ['de', 'de-x-einfach']) {
  test(`${lang}: homepage links to chapter eight without embedding the form`, () => {
    const document = loadPage(homePath(lang));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    const sourceLang = lang === 'de-x-einfach' ? 'de-x-einfach' : 'de';
    const expectedTitle = smartQuotes(frontmatterTitle(`src/content/pages/${sourceLang}/index.mdx`), lang);
    assert.ok(expectedTitle && expectedTitle !== 'index');

    assert.equal(document.querySelector('[data-feedback-embed]'), null);
    assertFeedbackLink(document.querySelector('.footer-controls .lang-menu + a.feedback-link'), canonicalHref, expectedTitle);
    for (const selector of ['.side-nav', '.drawer']) {
      const links = document.querySelectorAll(`${selector} a[href$="/feedback.html"]`);
      assert.equal(links.length, 1);
      assert.equal(links[0].querySelector('.nav-chapter__number').textContent, '8');
    }
  });

  test(`${lang}: chapter eight links to translated feedback or the selected language's homepage`, () => {
    const document = loadPage(bookPath(lang, 'feedback'));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    assert.equal(document.querySelector('h1').textContent.trim(), '8. Feedback geben');
    assert.ok(!read(`dist/${bookPath(lang, 'feedback')}`).includes('info@wirmachen.wien'));
    const email = document.querySelector('.feedback-intro .feedback + p a[href="mailto:info@wirmachen.wien"]');
    assert.equal(email.textContent, 'info@wirmachen.wien');
    const targets = languages.map(code => feedbackForms[code] ? bookUrl(code, 'feedback') : pageUrl(code, 'index'));
    assert.deepEqual([...document.querySelectorAll('.head-language a')].map(a => a.getAttribute('href')), targets);
    for (const id of ['drawer-language', 'foot-language']) {
      assert.deepEqual([...document.getElementById(id).options].map(option => option.value), targets);
    }
    assert.deepEqual([...document.querySelectorAll('head link[hreflang]')].map(a => a.getAttribute('hreflang')), ['de', 'de-x-einfach', 'x-default']);
    assert.equal(document.querySelectorAll('[data-feedback-embed]').length, 1);
    const feedback = document.querySelector('.feedback-intro > .feedback[data-feedback]');
    assert.ok(feedback);
    assert.ok(feedback.classList.contains('feedback') && feedback.classList.contains('shape'));
    assert.equal(feedback.querySelectorAll('a').length, 0);

    const embed = feedback.querySelector('[data-feedback-embed]');
    const sources = JSON.parse(embed.dataset.sources);
    assert.ok(sources.some(entry => entry.url.endsWith(`/book/${lang}/glossary.html`) && entry.passage));
    assert.ok(sources.some(entry => entry.url.endsWith(`/${lang}/`) && !entry.passage));
    assert.ok(sources.every(entry => new URL(entry.url).pathname.includes(`/${lang}/`)));
    assert.equal(embed.getAttribute('data-form-url'), feedbackForms[lang].url);
    assert.equal(embed.getAttribute('data-page-url'), canonicalHref);
    assert.equal(embed.getAttribute('data-page-title'), '8. Feedback geben');
    assert.equal(embed.getAttribute('data-form-title'), 'Feedback geben');

    assert.equal(document.querySelectorAll('a.feedback-link').length, 0);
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
  });

  test(`${lang}: contents lists feedback as a chapter and keeps its footer shortcut`, () => {
    const document = loadPage(bookPath(lang, 'contents'));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    const expectedTitle = document.querySelector('h1').textContent.trim();
    assert.ok(expectedTitle && expectedTitle !== 'contents');

    assert.equal(document.querySelectorAll('.feedback[data-feedback]').length, 0);
    assert.equal(document.querySelectorAll('main a.feedback-link').length, 0);
    assertFeedbackLink(document.querySelector('.site-footer a.feedback-link'), canonicalHref, expectedTitle);
    assert.ok(document.querySelector('main a[href$="/feedback.html"]'));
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
