import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { figureImageProps } from '../../src/lib/figure-image.ts';
import { parseSource } from '../audio/content.mjs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('paired photos advertise their smaller desktop slots and full-width mobile slots', () => {
  const photo = { width: 4000, height: 6000, format: 'jpg' };
  const single = figureImageProps(photo);
  const pair = figureImageProps(photo, { pairFraction: 4 / 13 });
  assert.match(pair.sizes, /min-width: 40rem/);
  assert.ok(pair.sizes.includes(String(4 / 13)));
  assert.ok(pair.sizes.endsWith(single.sizes.split(', ').at(-1)));
  assert.equal(pair.format, 'webp');
});

test('paired layout stacks by default, uses natural proportions on wide screens, and never crops', () => {
  const css = read('src/styles/global.css');
  assert.match(css, /\.figure__images--pair\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /@media \(min-width: 40rem\)\s*\{\s*\.figure__images--pair\s*\{ grid-template-columns: var\(--figure-pair-columns\)/);
  const component = read('src/components/Figure.astro');
  assert.match(component, /secondAlt === undefined/);
  assert.match(component, /image\.width \/ image\.height/);
  assert.match(component, /secondImage\.width \/ secondImage\.height/);
  assert.equal((component.match(/<figcaption>/g) ?? []).length, 1);
});

test('photos fill the frame box and paired images share only one outer bleed', () => {
  const css = read('src/styles/global.css');
  assert.match(css, /\.figure__media--image\s*\{ aspect-ratio: var\(--figure-image-ratio\)/);
  assert.match(css, /\.figure__media--image > \.figure__stage\s*\{ position: absolute; inset: 0;/);
  assert.match(css, /\.figure__media--image > \.figure__stage > img\s*\{ block-size: 100%; object-fit: cover;/);
  const drawn = read('src/styles/drawn-elements.css');
  assert.match(drawn, /\.figure__images--pair > \.figure__media\s*\{ margin-inline: 0; align-self: start;/);
  const figure = read('src/components/Figure.astro');
  assert.match(figure, /image && frame !== 'white' && 'figure__media--image'/);
});

test('grouping chapter-two photos and their credit does not change spoken narration', () => {
  const source = read('src/content/book/en/02.mdx');
  const group = /<Figure\s+src="wirmachenwien-meidling-youtopia-katrinapuke-250922-056\.jpg"[\s\S]*?<\/Figure>/;
  assert.match(source, group);
  const ungrouped = source.replace(group, '<Figure src="first.jpg" alt="First photo" />\n\n<Figure src="second.jpg" alt="Second photo" />');
  const narration = mdx => parseSource(mdx, 'en', {}).blocks.map(({ kind, text, narration }) => ({ kind, text, narration }));
  assert.deepEqual(narration(source), narration(ungrouped));
});
