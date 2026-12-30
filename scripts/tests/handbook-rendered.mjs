// Build first: pnpm run build && node --test scripts/tests/handbook-rendered.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { chapterUrlSlug } from '../../src/lib/chapter-slug.ts';
import { defaultLang, languages, site, base } from '../../handbook.config.ts';
import { audioPublication } from '../../src/lib/audio-publication.mjs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SOURCE_LANG = 'en';
const chapters = lang => readdirSync(new URL(`../../src/content/book/${lang}/`, import.meta.url))
  .filter(file => file.endsWith('.mdx')).map(file => file.replace(/\.mdx$/, '')).sort();
const sourceChapters = chapters(SOURCE_LANG);
function page(lang, chapter) {
  const title = read(`src/content/book/${lang}/${chapter}.mdx`)
    .match(/^title:\s*(.+)$/m)[1].replace(/^["'](.*)["']$/, '$1');
  const folder = lang === defaultLang ? 'book' : `book/${lang}`;
  return parseHTML(read(`dist/${folder}/${chapterUrlSlug(chapter, title)}.html`)).document.querySelector('main');
}

const chapterSlideshows = {
  '02': ['start-superblock-initiative-en.pdf', 'playful-interventions-en.pdf'],
  '03': ['tactical-urbanism-de.pdf', 'street-design-workshop-de.pdf'],
  '04': ['organising-for-change-en.pdf'],
  '05': ['monitoring-en.pdf'],
};

test('all six supplementary slide PDFs are published unchanged', () => {
  for (const file of Object.values(chapterSlideshows).flat()) {
    const source = readFileSync(new URL(`../../public/resources/slideshows/${file}`, import.meta.url));
    const published = readFileSync(new URL(`../../dist/resources/slideshows/${file}`, import.meta.url));
    assert.equal(source.subarray(0, 5).toString(), '%PDF-');
    assert.deepEqual(published, source, file);
  }
});

for (const lang of languages) {
  test(`${lang}: bookmark passage keys cover chapters and the glossary independently of feedback`, () => {
    const main = page(lang, '02');
    for (const selector of ['[data-prose] > p', '[data-prose] > ul > li', '[data-slides]']) {
      assert.match(main.querySelector(selector).dataset.passage, /^[a-f0-9]{16}$/);
    }
    assert.ok(page(lang, 'glossary').querySelector('dt[data-passage]'));
  });

  test(`${lang}: slideshow buttons inherit chapter language for tooltips and accessible names`, () => {
    const { nav } = JSON.parse(read('src/data/locales.json'))[lang];
    for (const chapter of ['02', '03']) {
      const main = page(lang, chapter);
      for (const [direction, label] of [['prev', nav.previous], ['next', nav.next]]) {
        const button = main.querySelector(`[data-slide-${direction}]`);
        assert.equal(button.getAttribute('title'), label);
        assert.equal(button.getAttribute('aria-label'), label);
      }
    }
  });

  test(`${lang}: supplementary slides remain in chapter materials with PDF and language notes`, () => {
    const heading = { de: 'Materialien', 'de-x-einfach': 'Materialien', en: 'Materials', sl: 'Gradiva' }[lang];
    const languageNote = { de: /auf (Deutsch|Englisch)/, 'de-x-einfach': /auf (Deutsch|Englisch)/, en: /in (German|English)/, sl: /v (nemščini|angleščini)/ }[lang];
    for (const [chapter, files] of Object.entries(chapterSlideshows)) {
      const main = page(lang, chapter);
      const materialsHeading = [...main.querySelectorAll('h2')].find(node => node.textContent.trim() === heading);
      assert.ok(materialsHeading, `${chapter}: materials heading exists`);
      const materials = materialsHeading.nextElementSibling;
      assert.equal(materials.tagName, 'UL');
      const links = [...main.querySelectorAll('a[href^="/resources/slideshows/"]')];
      assert.deepEqual(links.map(link => link.getAttribute('href')), files.map(file => `/resources/slideshows/${file}`));
      for (const link of links) {
        assert.ok(materials.contains(link), 'slides are supplementary materials, not main chapter content');
        const label = link.closest('li').textContent;
        assert.match(label, /\(PDF, .+\)/);
        assert.match(label, languageNote);
        if (lang === 'de-x-einfach' && chapter === '03') assert.match(label, /nicht in Einfacher Sprache/);
      }
    }
  });

  test(`${lang}: every language picker offers the same four same-page targets`, () => {
    const home = lang === defaultLang ? 'index.html' : `${lang}/index.html`;
    const { document } = parseHTML(read(`dist/${home}`));
    const picker = document.querySelector('.head-language');
    assert.deepEqual([...picker.querySelectorAll('a')].map(a => a.getAttribute('hreflang')), languages);
    assert.equal(picker.querySelector('[aria-current]').getAttribute('hreflang'), lang);
    assert.equal(picker.querySelector('[hreflang="de-x-einfach"]').textContent.trim(), 'Deutsch in einfacher Sprache');
    const links = [...picker.querySelectorAll('a')];
    for (const id of ['foot-language', 'drawer-language']) {
      const select = document.getElementById(id);
      const options = [...select.querySelectorAll('option')];
      assert.deepEqual(options.map(o => [o.value, o.textContent]), links.map(a => [a.getAttribute('href'), a.textContent.trim()]));
      assert.equal(select.querySelector('option[selected]').value, picker.querySelector('[aria-current]').getAttribute('href'));
    }
  });

  test(`${lang}: the homepage repeats the localized footer funding notice before the licence`, () => {
    const home = lang === defaultLang ? 'index.html' : `${lang}/index.html`;
    const { document } = parseHTML(read(`dist/${home}`));
    const notice = JSON.parse(read('src/data/locales.json'))[lang]['eu-funding'].disclaimer;
    assert.equal(document.querySelector('.footer-eu-notice p').textContent.trim(), notice);
    const main = document.querySelector('main').textContent;
    assert.ok(main.includes(notice));
    assert.ok(main.indexOf(notice) < main.indexOf('CC BY 4.0'));
    for (const selector of ['main', '.footer-cc-notice']) {
      const text = document.querySelector(selector).textContent.replaceAll('\u00a0', ' ');
      assert.ok(text.includes('CC BY 4.0 Wir machen Wien, Changing Cities & Prostorož.'));
    }
  });

  test(`${lang}: homepage raster logos and figures use right-sized WebP variants`, () => {
    const home = lang === defaultLang ? 'index.html' : `${lang}/index.html`;
    const { document } = parseHTML(read(`dist/${home}`));
    for (const logo of document.querySelectorAll('.partner-logos__logo:not(.partner-logos__logo--changing-cities)')) {
      assert.match(logo.getAttribute('src'), /\.webp$/);
      assert.match(logo.getAttribute('srcset'), /1x,.*2x,.*3x/);
      assert.ok(Number(logo.getAttribute('width')) <= 198);
      assert.equal(logo.getAttribute('loading'), 'lazy');
    }
    assert.match(document.querySelector('.partner-logos__logo--changing-cities').getAttribute('src'), /\.svg$/);
    const opener = document.querySelector('main .figure img');
    assert.equal(opener.getAttribute('loading'), 'eager');
    assert.match(opener.getAttribute('sizes'), /52rem/);
    assert.ok(Number(opener.getAttribute('width')) < 1000);
    const erasmus = document.querySelector('main .figure--small img');
    assert.match(erasmus.getAttribute('srcset'), / 266w/);
    assert.match(erasmus.getAttribute('srcset'), / 532w/);
    assert.equal(Number(erasmus.getAttribute('width')), 266);
    const euStem = lang.startsWith('de') ? 'de' : lang === 'sl' ? 'sl' : 'en';
    const euLight = document.querySelector('.footer-eu-notice .footer-eu-logo--light');
    const euDark = document.querySelector('.footer-eu-notice .footer-eu-logo--dark');
    assert.ok(euLight && euDark);
    assert.ok(document.querySelector('.footer-eu-notice + .footer-cc-notice a[rel="license"]'));
    assert.match(euLight.getAttribute('src'), new RegExp(`co-funded-eu-${euStem}\\.[^/]+\\.webp$`));
    assert.match(euDark.getAttribute('src'), new RegExp(`co-funded-eu-${euStem}-dark\\.[^/]+\\.webp$`));
    for (const euLogo of [euLight, euDark]) {
      assert.match(euLogo.getAttribute('srcset'), /1x,.*2x,.*3x/);
      assert.equal(Number(euLogo.getAttribute('width')), 160);
      assert.equal(euLogo.getAttribute('loading'), 'lazy');
    }
  });

  test(`${lang}: chapter seven leads to feedback`, () => {
    const work = JSON.parse(read('src/data/works.json'))[lang];
    assert.deepEqual(work.chapters.filter(chapter => chapter.web !== false).map(chapter => chapter.file),
      ['contents', '01', '02', '03', '04', '05', '06', 'glossary', 'feedback']);
    const glossary = page(lang, 'glossary');
    assert.match(glossary.querySelector('h1').textContent, /^7\. /);
    const navigation = glossary.ownerDocument.querySelector('.side-nav .nav-list--chapters');
    assert.deepEqual([...navigation.querySelectorAll('.nav-chapter__number')].map(node => node.textContent),
      ['1', '2', '3', '4', '5', '6', '7', '8']);
    assert.ok(navigation.lastElementChild.querySelector('a').getAttribute('href').endsWith('/feedback.html'));
    assert.ok(page(lang, '06').querySelector('.pagination a[rel="next"]').getAttribute('href').endsWith('/glossary.html'));
    const next = glossary.querySelector('.pagination a[rel="next"]');
    assert.ok(next.getAttribute('href').endsWith('/feedback.html'));
    assert.equal(page(lang, 'feedback').querySelector('.pagination a[rel="next"]'), null);
    assert.match(glossary.querySelector('.pagination a[rel="prev"]').getAttribute('href'), /\/06-/);
  });

  test(`${lang}: handbook has no duplicate headings or published editorial placeholders`, () => {
    const home = lang === defaultLang ? 'index.html' : `${lang}/index.html`;
    const pages = [parseHTML(read(`dist/${home}`)).document.querySelector('main'),
      ...chapters(lang).map(chapter => page(lang, chapter))];
    for (const main of pages) {
      assert.equal(main.querySelectorAll('h1').length, 1, 'each page needs a real title');
      const headings = [...main.querySelectorAll('h1, h2, h3')].map(node => node.textContent.trim().replace(/[.?!]$/, ''));
      assert.equal(new Set(headings).size, headings.length, 'headings must not repeat');
      assert.doesNotMatch(main.textContent, /\[(?:add\b|To be embedded|Ziele und Absichten|Cilji in nameni|weiteren Autor|nadaljnji sodelujoči)|(?:Kapitel|poglavje) x\b/);
      assert.doesNotMatch(main.textContent, /Here.s a replacement|The links are relative to chapter|it hasn.t been added to the website/);
      for (const code of main.querySelectorAll('pre code')) {
        assert.doesNotMatch(code.textContent, /^#{1,3}\s/m, 'handbook sections must not be fenced as example code');
      }
      assert.equal(main.querySelector('a[href*="app.notion.com"]'), null, 'internal editing notes must not be published');
    }
  });

  test(`${lang}: superblock steps stay in one seven-item list before the mascot`, () => {
    const lists = [...page(lang, '02').querySelectorAll('ol')]
      .filter(node => !node.classList.contains('crumbs__list'));
    assert.equal(lists.length, 2);
    assert.equal(lists[0].children.length, 7);
    assert.ok(lists[0].nextElementSibling.classList.contains('mascot-box'));
    assert.equal(lists[1].children.length, 7);
  });

  const printPath = `dist-pdf/toolbox-city-changer-${lang}.html`;
  test(`${lang}: print export preserves both seven-step lists and nested workshop tools`, {
    skip: !existsSync(new URL(`../../${printPath}`, import.meta.url)),
  }, () => {
    const { document } = parseHTML(read(printPath));
    const chapter = document.querySelector('#file-02');
    const lists = [...chapter.querySelectorAll('ol')].filter(node => !node.closest('.question'));
    assert.deepEqual(lists.map(node => node.children.length), [7, 7]);
    assert.equal(lists[1].querySelectorAll('ul').length, 2);
    assert.equal(chapter.querySelector('.mascot-box pre'), null);
    assert.doesNotMatch(chapter.textContent, /TODO|\[To be embedded\]/);
  });
}

for (const lang of languages.filter(lang => lang !== SOURCE_LANG)) {
  // Einfache Sprache adapts the German report/current German edition, while
  // the other translations continue to track the English editorial source.
  const editorialSource = lang === 'de-x-einfach' ? 'de' : SOURCE_LANG;
  test(`${lang}: every English source chapter has a translation`, () => {
    assert.deepEqual(chapters(lang), sourceChapters);
  });

  test(`${lang}: updated chapters retain ${editorialSource} section and interactive component coverage`, () => {
    for (const chapter of sourceChapters) {
      const source = page(editorialSource, chapter).querySelector('[data-prose]');
      const translated = page(lang, chapter).querySelector('[data-prose]');
      for (const selector of ['h1', 'h2', 'h3', 'h4', 'li', 'table', 'tr', 'details', 'figure.figure', '.question', '.mascot-box', '.feature-box']) {
        assert.equal(translated.querySelectorAll(selector).length, source.querySelectorAll(selector).length,
          `${chapter}: ${selector}`);
      }
      // Section order must agree too, not just the aggregate heading count.
      const structure = node => [...node.querySelectorAll('h1, h2, h3, h4, table, details, figure.figure, .question, .mascot-box, .feature-box')]
        .map(element => element.tagName + ':' + [...element.classList].filter(name => ['question', 'mascot-box', 'feature-box'].includes(name)).join('.'));
      assert.deepEqual(structure(translated), structure(source), `${chapter}: section/component order`);
      // Automatic glossary marks depend on language-specific word forms; only
      // author-supplied inline definitions must have one-to-one coverage.
      const definitions = candidate => (read(`src/content/book/${candidate}/${chapter}.mdx`)
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '').match(/<DefinitionTerm\b/g) ?? []).length;
      assert.equal(definitions(lang), definitions(editorialSource), `${chapter}: inline definitions`);
    }
  });

  test(`${lang}: chapter references and external sources match ${editorialSource}`, () => {
    // Automatic glossary links depend on wording and inflection, not authored
    // reference coverage (they used to be buttons, outside this link check).
    const canonicalExternal = {
      'https://prostoroz.org/': 'https://www.prostoroz.org/eng',
      'https://www.prostoroz.org/': 'https://www.prostoroz.org/eng',
      'https://www.prostoroz.org/projekti/intervencije': 'https://www.prostoroz.org/projects/interventions',
      'https://www.prostoroz.org/projekti/najcenejsa-mestna-klop': 'https://www.prostoroz.org/projects/the-cheapest-city-bench',
    };
    // The form destination and reset link are edition-specific and checked in feedback.test.mjs.
    const targets = main => [...main.querySelectorAll('[data-prose] a[href]:not([data-definition])')]
      .filter(link => !link.closest('.feedback[data-feedback]'))
      .map(link => link.getAttribute('href')).filter(href => !href.startsWith('#'))
      .map(href => {
        const url = new URL(href, site);
        if (url.origin === new URL(site).origin) {
          // Download translations can arrive independently. These are checked
          // for existence by check-site, not for cross-language source parity.
          if (url.pathname.startsWith(`${base}resources/`)) return null;
          const chapter = url.pathname.match(/\/book\/(?:[a-z]+(?:-[a-z]+)*\/)?(\d+)-[^/]+\.html$/)?.[1];
          if (chapter) return `chapter:${chapter}`;
        }
        return canonicalExternal[url.href] ?? url.href;
      }).filter(Boolean).sort();
    for (const chapter of sourceChapters) {
      assert.deepEqual(targets(page(lang, chapter)), targets(page(editorialSource, chapter)), `${chapter}: reference targets`);
    }
  });
}

for (const [lang, href] of [
  ['en', '/resources/awesome-street-radar-en.pdf'],
  ['de', '/resources/leiwande-strassenradar.pdf'],
  ['de-x-einfach', '/resources/leiwande-strassenradar.pdf'],
]) test(`${lang}: Radar download is linked from chapter two and the rendered glossary`, () => {
  assert.ok(existsSync(new URL(`../../dist${href}`, import.meta.url)));
  for (const chapter of ['02', 'glossary']) {
    const link = page(lang, chapter).querySelector(`a[href="${href}"]`);
    assert.ok(link, `${chapter}: clickable Radar download`);
    assert.match(link.textContent, /PDF/);
  }
});

test('chapter players declare the published MP3 type without preloading', () => {
  for (const track of audioPublication().chapters) {
    const audio = page(track.lang, track.file).querySelector('audio');
    assert.equal(audio.getAttribute('preload'), 'none');
    assert.equal(audio.hasAttribute('src'), false, 'audio src would override the typed source');
    assert.equal(audio.querySelector('source[type="audio/mpeg"]').getAttribute('src'), track.track.url);
  }
});

test('de-x-einfach: playback and audiobook use only the separately narrated edition', () => {
  const publication = audioPublication();
  for (const chapter of sourceChapters) {
    const track = publication.chapters.find(c => c.id === `de-x-einfach/${chapter}`);
    const audio = page('de-x-einfach', chapter).querySelector('audio');
    if (track) {
      assert.ok(audio, chapter);
      assert.equal(audio.querySelector('source').getAttribute('src'), track.track.url);
      assert.match(track.track.file, /\/de-x-einfach\//);
    } else assert.equal(audio, null);
  }
  const { document } = parseHTML(read('dist/de-x-einfach/index.html'));
  assert.doesNotMatch(document.querySelector('main').textContent, /keine geprüfte Fassung in Leichter Sprache/);
  const book = publication.audiobooks.find(b => b.lang === 'de-x-einfach');
  const download = document.querySelector('a[href$=".m4b"]');
  if (book) {
    assert.ok(download);
    assert.equal(download.getAttribute('href'), book.url);
    assert.match(book.file, /\/de-x-einfach\//);
  } else assert.equal(download, null);
});

test('downloads publish only final PDF/EPUB files', () => {
  const dir = new URL('../../dist/downloads/', import.meta.url);
  if (!existsSync(dir)) return;
  assert.deepEqual(readdirSync(dir).filter(name => name.toLowerCase().endsWith('.html')), []);
});

test('former chapter title URLs redirect to the current translated titles', () => {
  for (const [lang, chapter, oldSlug] of [
    ['en', '04', '04-mobilisation-and-strategies-for-change'],
    ['de', '02', '02-superblocks-starten'],
    ['de', '04', '04-mobilisierung-und-strategien-des-wandels'],
    ['sl', '02', '02-kako-zaceti-s-superbloki'],
    ['sl', '04', '04-mobilizacija-in-strategije-sprememb'],
  ]) {
    const folder = lang === defaultLang ? 'book' : `book/${lang}`;
    const { document } = parseHTML(read(`dist/${folder}/${oldSlug}.html`));
    const refresh = document.querySelector('meta[http-equiv="refresh"]');
    const title = read(`src/content/book/${lang}/${chapter}.mdx`).match(/^title:\s*(.+)$/m)[1].replace(/^["'](.*)["']$/, '$1');
    assert.ok(refresh?.getAttribute('content').includes(`${base.replace(/\/$/, '')}/${folder}/${chapterUrlSlug(chapter, title)}`), `${lang}: ${oldSlug}`);
  }
});
