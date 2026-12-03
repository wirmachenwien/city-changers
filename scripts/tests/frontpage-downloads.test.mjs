import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { audioPublication } from '../../src/lib/audio-publication.mjs';
import { formatDownloadSize } from '../../src/lib/download-size.ts';
import { defaultLang } from '../../handbook.config.ts';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('formatDownloadSize formats KB and localized MB values', () => {
  assert.equal(formatDownloadSize(512000, 'en'), '500 KB');
  assert.equal(formatDownloadSize(4309333, 'en'), '4.1 MB');
  assert.equal(formatDownloadSize(38187076, 'en'), '36.4 MB');
  assert.equal(formatDownloadSize(4311480, 'de'), '4,1 MB');
  assert.equal(formatDownloadSize(40774756, 'de'), '38,9 MB');
  assert.equal(formatDownloadSize(4311480, 'de-x-einfach'), '4,1 MB');
  assert.equal(formatDownloadSize(41964205, 'sl'), '40,0 MB');
});

test('frontpages label the ebook download and show format and size metadata under ebook and audiobook buttons', {
  skip: !existsSync(new URL('../../dist/index.html', import.meta.url)),
}, () => {
  const manifest = audioPublication();
  const expectedEbookLabels = {
    en: 'Download ebook',
    de: 'E-Book herunterladen',
    'de-x-einfach': 'E-Book herunterladen',
    sl: 'Prenesi e-knjigo',
  };

  for (const lang of ['en', 'de', 'de-x-einfach', 'sl']) {
    const page = lang === defaultLang ? 'dist/index.html' : `dist/${lang}/index.html`;
    const { document } = parseHTML(read(page));
    const items = [...document.querySelectorAll('.download-buttons .download-buttons__item')];
    assert.ok(items.length >= 2, lang);

    const pdfItem = items.find((item) => item.querySelector('a')?.getAttribute('href')?.endsWith('.pdf'));
    assert.ok(pdfItem, `${lang}: PDF button`);
    const pdfFile = new URL(`../../dist/downloads/toolbox-city-changer-${lang}.pdf`, import.meta.url);
    const pdfMeta = pdfItem.querySelector('.download-buttons__meta')?.textContent.trim();
    if (existsSync(pdfFile)) {
      assert.equal(pdfMeta, `PDF · ${formatDownloadSize(statSync(pdfFile).size, lang)}`);
    } else {
      assert.equal(pdfMeta, 'PDF');
    }

    const epubItem = items.find((item) => item.querySelector('a')?.getAttribute('href')?.endsWith('.epub'));
    assert.ok(epubItem, `${lang}: ebook button`);
    assert.equal(epubItem.querySelector('.button-link__content')?.textContent.trim(), expectedEbookLabels[lang]);

    const epubFile = new URL(`../../dist/downloads/toolbox-city-changer-${lang}.epub`, import.meta.url);
    const epubMeta = epubItem.querySelector('.download-buttons__meta')?.textContent.trim();
    if (existsSync(epubFile)) {
      assert.equal(epubMeta, `EPUB · ${formatDownloadSize(statSync(epubFile).size, lang)}`);
    } else {
      assert.equal(epubMeta, 'EPUB');
    }

    const audioBook = manifest.audiobooks.find((book) => book.lang === lang);
    const audioItem = items.find((item) => item.querySelector('a')?.getAttribute('href')?.endsWith('.m4b'));
    if (audioBook) {
      assert.ok(audioItem, `${lang}: audiobook button`);
      assert.equal(
        audioItem.querySelector('.download-buttons__meta')?.textContent.trim(),
        `M4B · ${formatDownloadSize(audioBook.bytes, lang)}`,
      );
    } else {
      assert.equal(audioItem, undefined, `${lang}: no audiobook button`);
    }
  }
});

test('brand guide SideBySideButtons showcase omits frontpage download metadata', {
  skip: !existsSync(new URL('../../dist/brand.html', import.meta.url)),
}, () => {
  const { document } = parseHTML(read('dist/brand.html'));
  assert.equal(document.querySelector('.download-buttons .download-buttons__meta'), null);
});
