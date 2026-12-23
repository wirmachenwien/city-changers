import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { feedbackForms, feedbackUrl } from '../../src/lib/feedback.ts';
import { initFeedback } from '../../src/scripts/feedback.ts';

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

test('form loads immediately, once per page, including after a page swap', () => {
  const { document, window } = parseHTML('<html><body></body></html>');
  const previous = { document: globalThis.document, window: globalThis.window };
  globalThis.document = document;
  globalThis.window = window;
  window.location = { href: 'https://toolbox.wirmachen.wien/book/de/02.html#ideen' };
  const markup = `<div data-feedback><div data-feedback-embed data-form-url="${feedbackForms.de.url}" data-page-title="Straßen &amp; Plätze" data-form-title="Feedback geben"></div></div>`;
  try {
    for (let page = 0; page < 2; page++) {
      document.body.innerHTML = markup;
      initFeedback();
      initFeedback();
      const frame = document.querySelector('iframe');
      assert.equal(frame.title, 'Feedback geben');
      const url = new URL(frame.src);
      assert.equal(url.searchParams.get('page_url'), window.location.href);
      assert.equal(url.searchParams.get('page_title'), 'Straßen & Plätze');
      assert.equal(url.searchParams.get('source'), 'toolbox');
      assert.equal(document.querySelectorAll('iframe').length, 1);
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test('feedback uses the shared hand-drawn shape without a separate form link', () => {
  const component = readFileSync(new URL('../../src/components/Feedback.astro', import.meta.url), 'utf8');
  assert.match(component, /class="feedback shape"/);
  assert.doesNotMatch(component, /<a\b|data-feedback-link/);
});

test('small feedback links use the language-specific form and page identification', () => {
  const component = readFileSync(new URL('../../src/components/FeedbackLink.astro', import.meta.url), 'utf8');
  assert.match(component, /feedbackForms\[lang\]/);
  assert.match(component, /form &&/);
  assert.match(component, /feedbackUrl\(form.url, canonical\(pageUrl\), pageTitle\)/);
  assert.match(component, /<Icon name="feedback" \/>/);
  const footer = readFileSync(new URL('../../src/components/Footer.astro', import.meta.url), 'utf8');
  assert.match(footer, /<FeedbackLink \{lang\} \{pageUrl\} \{pageTitle\}/);
  const chapter = readFileSync(new URL('../../src/layouts/BookLayout.astro', import.meta.url), 'utf8');
  assert.match(chapter, /isChapter && <div><FeedbackLink/);
  assert.ok(chapter.indexOf('<FeedbackLink {lang}') > chapter.indexOf('</Prose>'));
});
