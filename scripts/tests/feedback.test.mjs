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
const project = JSON.parse(read('src/data/project.json'));
const partners = JSON.parse(read('src/data/partners.json'));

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
  if (link.closest('.site-footer')) {
    assert.equal(link.querySelector('svg'), null);
    assert.deepEqual([...link.parentElement.querySelectorAll('a')].map(a => a.getAttribute('href')), [
      ...partners.map(partner => partner.href), link.getAttribute('href'), project.legalUrl, project.repositoryUrl,
    ]);
    assert.ok(link.parentElement.textContent.includes(`. ${link.textContent.trim()}. ${link.nextElementSibling.textContent}`));
    assert.equal(link.getAttribute('data-css-underline'), 'text');
  } else {
    assert.ok(link.querySelector('svg.icon'), 'chapter feedback link includes its icon');
  }
  const lang = link.ownerDocument.documentElement.lang;
  assert.equal(link.textContent.trim(), feedbackForms[lang].label);
  const url = new URL(link.getAttribute('href'), expectedUrl);
  assert.equal(url.origin, new URL(expectedUrl).origin);
  assert.equal(url.pathname, bookUrl(lang, 'feedback'));
  assert.equal(url.searchParams.get('page_url'), expectedUrl);
  assert.equal(url.searchParams.get('page_title'), expectedTitle);
  assert.equal(url.searchParams.get('source'), 'toolbox');
}

test('each edition uses its designated feedback form', () => {
  assert.equal(feedbackForms.de.url, 'https://forms.wirmachen.wien/form/8HLD4Ai1');
  assert.equal(feedbackForms['de-x-einfach'].url, feedbackForms.de.url);
  assert.equal(feedbackForms.en.url, 'https://forms.wirmachen.wien/form/QzLGxpQc');
  assert.equal(feedbackForms.sl.url, 'https://forms.wirmachen.wien/form/DJsf1Jg6');
});

test('hidden fields preserve URLs, Unicode titles and the toolbox source', () => {
  const page = 'https://toolbox.wirmachen.wien/book/de/02.html?query=Straße&test=1#ideen';
  const title = 'Straßen & Plätze: „Ideen“';
  const url = new URL(feedbackUrl(feedbackForms.de.url, page, title));
  assert.equal(url.searchParams.get('page_url'), page);
  assert.equal(url.searchParams.get('page_title'), title);
  assert.equal(url.searchParams.get('source'), 'toolbox');
});

test('form loads immediately, once per page, using canonical page_url without query or fragment', async () => {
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
      await initFeedback();
      await initFeedback();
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
    await initFeedback();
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
    const sources = JSON.stringify([{ url: source, title: '7. Glossar', chapter: 'glossary' }]);
    document.querySelector('[data-feedback-embed]').dataset.sources = sources;
    await initFeedback();
    const fromChapter = new URL(document.querySelector('iframe').src);
    assert.equal(fromChapter.searchParams.get('page_url'), source);
    assert.equal(fromChapter.searchParams.get('page_title'), '7. Glossar');
    assert.equal(fromChapter.searchParams.has('page_excerpt'), false);
    for (const invalid of [source.replace('/de/', '/de-x-einfach/'), source + '?other=1', source.replace('glossary', 'unknown')]) {
      incoming.searchParams.set('page_url', invalid);
      window.location.href = incoming.href;
      document.body.innerHTML = markup;
      document.querySelector('[data-feedback-embed]').dataset.sources = sources;
      await initFeedback();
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

for (const lang of languages) {
  const form = feedbackForms[lang];
  test(`${lang}: both form routes use only the published passage, with a removable reference`, async () => {
    const chapter = chapterMeta(lang, '02');
    const html = read(`dist/${chapter.path}`);
    const doc = parseHTML(html).document;
    const target = doc.querySelector('[data-prose] > p[data-passage]');
    const link = new URL(doc.querySelector('[data-bookmark-feedback]').href, 'https://example.org');
    assert.equal(link.searchParams.get('chapter'), '02');
    assert.ok(doc.querySelector('[data-prose] li[data-passage]'));
    assert.ok(loadPage(bookPath(lang, 'glossary')).querySelector('[data-prose] dt[data-passage]'));
    const previous = { document: globalThis.document, window: globalThis.window, fetch: globalThis.fetch };
    try {
      for (const id of [target.dataset.passage, 'aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb', 'invalid']) {
        const document = loadPage(bookPath(lang, 'feedback'));
        globalThis.document = document;
        link.searchParams.set('passage', id);
        link.searchParams.set('page_excerpt', 'unpublished text');
        globalThis.window = { location: { href: link.href } };
        const requests = [];
        globalThis.fetch = async path => {
          requests.push(path);
          if (id === 'bbbbbbbbbbbbbbbb') throw new TypeError('offline');
          return new Response(html);
        };
        await initFeedback(node => node.textContent);
        assert.deepEqual(requests, id === 'invalid' ? [] : [new URL(doc.querySelector('link[rel=canonical]').href).pathname]);
        const expected = id === target.dataset.passage
          ? [...target.textContent.replace(/\s+/g, ' ').trim()].slice(0, 200).join('') : null;
        for (const url of [document.querySelector('[data-feedback-embed] iframe').src, document.querySelector('[data-feedback-direct]').getAttribute('href')]) {
          const destination = new URL(url);
          assert.equal(destination.origin + destination.pathname, form.url);
          const params = destination.searchParams;
          assert.equal(params.get('page_excerpt'), expected);
          assert.equal(params.get('page_title'), chapter.title);
        }
        assert.equal(document.querySelector('[data-feedback-quote]').hidden, !expected);
        if (expected) assert.equal(document.querySelector('[data-feedback-quote]').textContent,
          lang === 'en' ? `“${expected}”` : `„${expected}“`);
        assert.equal(document.querySelector('[data-feedback-title]').textContent, chapter.title);
        assert.equal(document.querySelector('[data-feedback-context] a').href, bookUrl(lang, 'feedback'));
      }
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    }
  });

  test(`${lang}: homepage links to chapter eight without embedding the form`, () => {
    const document = loadPage(homePath(lang));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    const expectedTitle = smartQuotes(frontmatterTitle(`src/content/pages/${lang}/index.mdx`), lang);
    assert.ok(expectedTitle && expectedTitle !== 'index');

    assert.equal(document.querySelector('[data-feedback-embed]'), null);
    assertFeedbackLink(document.querySelector('.footer-text a.feedback-link'), canonicalHref, expectedTitle);
    for (const selector of ['.side-nav', '.drawer']) {
      const links = document.querySelectorAll(`${selector} a[href$="/feedback.html"]`);
      assert.equal(links.length, 1);
      assert.equal(links[0].querySelector('.nav-chapter__number').textContent, '8');
    }
  });

  test(`${lang}: chapter eight links directly to the other feedback editions`, () => {
    const document = loadPage(bookPath(lang, 'feedback'));
    const canonicalHref = document.querySelector('link[rel="canonical"]').getAttribute('href');
    assert.equal(document.querySelector('h1').textContent.trim(), `8. ${form.label}`);
    assert.equal(document.querySelector('[data-chapter-audio]'), null);
    assert.ok(!read(`dist/${bookPath(lang, 'feedback')}`).includes('info@wirmachen.wien'));
    const email = document.querySelector('.feedback-intro .feedback + p a[href="mailto:info@wirmachen.wien"]');
    assert.equal(email.textContent, 'info@wirmachen.wien');
    const targets = languages.map(code => bookUrl(code, 'feedback'));
    assert.deepEqual([...document.querySelectorAll('.head-language a')].map(a => a.getAttribute('href')), targets);
    for (const id of ['drawer-language', 'foot-language']) {
      assert.deepEqual([...document.getElementById(id).options].map(option => option.value), targets);
    }
    assert.deepEqual([...document.querySelectorAll('head link[hreflang]')].map(a => a.getAttribute('hreflang')), [...languages, 'x-default']);
    assert.equal(document.querySelectorAll('[data-feedback-embed]').length, 1);
    const feedback = document.querySelector('.feedback-intro > .feedback[data-feedback]');
    assert.ok(feedback);
    const direct = new URL(feedback.querySelector('[data-feedback-direct]').getAttribute('href'));
    assert.equal(direct.origin + direct.pathname, feedbackForms[lang].url);
    assert.equal(direct.searchParams.get('page_url'), canonicalHref);
    assert.ok(feedback.querySelector('[data-feedback-context]').hidden);

    const embed = feedback.querySelector('[data-feedback-embed]');
    const sources = JSON.parse(embed.dataset.sources);
    const expectedPaths = [pageUrl(lang, 'index'), pageUrl(lang, 'search'), bookUrl(lang, 'contents'),
      ...['01', '02', '03', '04', '05', '06', 'glossary'].map(file => `/${chapterMeta(lang, file).path}`)];
    assert.deepEqual(sources.map(entry => new URL(entry.url).pathname).sort(), expectedPaths.sort());
    assert.equal(feedback.querySelector('[data-feedback-direct]').textContent.trim(), form.direct);
    assert.equal(feedback.querySelector('[data-feedback-context] a').textContent.trim(), form.reset);
    assert.equal(embed.getAttribute('data-form-url'), feedbackForms[lang].url);
    assert.equal(embed.getAttribute('data-page-url'), canonicalHref);
    assert.equal(embed.getAttribute('data-page-title'), `8. ${form.label}`);
    assert.equal(embed.getAttribute('data-form-title'), form.label);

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
    const feedback = document.querySelector('.contents-list a.contents-chapter[href$="/feedback.html"]');
    assert.equal(feedback.querySelector('.nav-chapter__number').textContent, '8');
    assert.equal(feedback.lastElementChild.textContent, `8. ${form.label}`);
  });
}

for (const lang of languages) {
  test(`${lang}: contents links preserve each chapter number once for screen readers`, () => {
    const document = loadPage(bookPath(lang, 'contents'));
    const chapters = JSON.parse(read('src/data/works.json'))[lang].chapters
      .filter(chapter => chapter.web !== false && chapter.file !== 'contents');
    const links = document.querySelectorAll('.contents-list a.contents-chapter');
    assert.equal(links.length, chapters.length);
    for (const [index, link] of links.entries()) {
      const { title } = chapterMeta(lang, chapters[index].file);
      const pebble = link.querySelector('.nav-chapter__number');
      assert.equal(pebble.getAttribute('aria-hidden'), 'true');
      assert.equal(link.querySelector('.visually-hidden').textContent.trim(), `${pebble.textContent}.`);
      pebble.remove();
      assert.equal(link.textContent.trim(), title);
    }
  });
}
