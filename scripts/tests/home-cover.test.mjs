import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { splitHomeIntro } from '../../src/lib/home-cover.ts';
import { defaultLang, languages } from '../../handbook.config.ts';

test('splitHomeIntro extracts heading, intro paragraphs, and primary button before remaining blocks', () => {
  const html = [
    '<h1 id="title">Toolbox for City Changers</h1>',
    '<p>First intro paragraph.</p>',
    '<p>Second intro paragraph.</p>',
    '<a class="button-link" href="book/01.html"><span class="button-link__content">Open</span></a>',
    '<aside class="mascot-box">Body</aside>',
    '<h2 id="next">Next section</h2>',
  ].join('\n');

  const { intro, rest } = splitHomeIntro(html);
  assert.match(intro, /^<h1 id="title">.*<\/a>$/s);
  assert.match(intro, /Second intro paragraph\./);
  assert.match(rest, /^<aside class="mascot-box">.*<h2 id="next">/s);
});

test('splitHomeIntro leaves content untouched if there is no intro button before h2', () => {
  const html = '<h1 id="title">Title</h1>\n<p>Intro</p>\n<h2 id="sec">Section</h2>\n<a class="button-link" href="#">Later</a>';
  assert.deepEqual(splitHomeIntro(html), { intro: '', rest: html });
});

for (const lang of languages) {
  const home = lang === defaultLang ? 'dist/index.html' : `dist/${lang}/index.html`;
  test(`${lang}: frontpage moves heading, intro text, and button into the cover figure`, {
    skip: !existsSync(new URL(`../../${home}`, import.meta.url)),
  }, () => {
    const { document } = parseHTML(readFileSync(new URL(`../../${home}`, import.meta.url), 'utf8'));
    const cover = document.querySelector('main > figure.figure.figure--cover');
    assert.ok(cover, `${lang}: hero cover figure exists`);
    const stage = cover.querySelector(':scope > .figure__media > .figure__stage');
    assert.ok(stage, `${lang}: cover stage exists`);
    assert.ok(stage.querySelector(':scope > img'), `${lang}: cover image is direct child of stage`);
    assert.ok(stage.querySelector(':scope > .cover-scrim'), `${lang}: cover scrim exists`);
    const content = stage.querySelector(':scope > .cover-content');
    assert.ok(content, `${lang}: cover content container exists`);
    assert.ok(content.querySelector('h1'), `${lang}: heading inside cover`);
    assert.ok(content.querySelector('p'), `${lang}: intro paragraph inside cover`);
    assert.ok(content.querySelector('a.button-link'), `${lang}: button inside cover`);
    assert.equal(cover.querySelector(':scope > figcaption'), null, `${lang}: cover omits photo credit caption`);

    const prose = document.querySelector('main > [data-prose]');
    assert.ok(prose, `${lang}: remaining prose exists`);
    assert.equal(prose.querySelector('h1'), null, `${lang}: no duplicate h1 in prose`);
    assert.ok(prose.firstElementChild?.classList.contains('mascot-box'), `${lang}: prose starts with mascot box`);
  });
}
