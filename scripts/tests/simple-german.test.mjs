import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { languages } from '../../handbook.config.ts';
import { normalizeLang, smartQuotes } from '../../src/lib/smart-quotes.ts';
import { smartQuotesRehypePlugin } from '../../src/lib/satteri-smart-quotes.ts';
import { makePlan } from '../audio/plan.mjs';

const edition = 'de-x-einfach';
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const json = path => JSON.parse(read(path));

test('simple German is a complete, separately selectable edition', () => {
  assert.ok(languages.includes(edition));
  for (const file of ['locales', 'nav', 'works', 'glossary']) {
    assert.ok(json(`src/data/${file}.json`)[edition], `${file}: edition missing`);
  }
  const files = lang => readdirSync(new URL(`../../src/content/book/${lang}`, import.meta.url)).sort();
  assert.deepEqual(files(edition), files('de'));
  const home = read(`src/content/pages/${edition}/index.mdx`);
  assert.match(home, /keine geprüfte Fassung in Leichter Sprache/);
  assert.match(home, /toolbox-city-changer-de-x-einfach\.pdf/);
  assert.match(home, /toolbox-city-changer-de-x-einfach\.epub/);
  for (const file of files(edition)) {
    const source = read(`src/content/book/${edition}/${file}`);
    assert.match(source, /^lang: de-x-einfach$/m);
    assert.doesNotMatch(source, /(?:\/book\/de\/|lang=["{]+["']?de["'}])/);
    assert.notEqual(source.replaceAll(edition, 'de'), read(`src/content/book/de/${file}`));
  }
});

test('simple German has the full glossary with independently written definitions', () => {
  const glossary = json('src/data/glossary.json');
  assert.deepEqual(glossary[edition].map(entry => entry.term), glossary.de.map(entry => entry.term));
  for (const entry of glossary[edition]) {
    assert.notEqual(entry.definition, glossary.de.find(original => original.term === entry.term).definition);
    assert.ok(entry.forms.length);
  }
});

test('simple German uses German quotation marks, including default-language fallback', () => {
  assert.equal(normalizeLang(edition), 'de');
  assert.equal(smartQuotes('"Ein Test"', edition), '„Ein Test“');
  const text = { type: 'text', value: '"Ein Test"' };
  smartQuotesRehypePlugin(edition)()({ type: 'root', children: [text] }, { data: {} });
  assert.equal(text.value, '„Ein Test“');
});

test('simple German has its own opted-in narration plan rather than the standard-German script', () => {
  const plan = makePlan();
  const chapters = plan.chapters.filter(chapter => chapter.lang === edition);
  assert.equal(chapters.length, 7);
  for (const chapter of chapters) {
    const standard = plan.chapters.find(c => c.id === `de/${chapter.file}`);
    assert.notDeepEqual(chapter.units.map(u => u.text), standard.units.map(u => u.text));
    assert.ok(chapter.id.startsWith(`${edition}/`));
  }
  assert.equal(plan.requiredOutputs.m4b, new Set(plan.chapters.map(chapter => chapter.lang)).size);
});
