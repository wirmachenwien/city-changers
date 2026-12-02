import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

test('chapter two publishes the street-design photos as one captioned responsive figure', () => {
  const html = readFileSync(new URL('../../dist/book/02-the-power-of-superblocks.html', import.meta.url), 'utf8');
  const { document } = parseHTML(html);
  const heading = document.querySelector('#design-your-street-together');
  const figure = heading.nextElementSibling;
  assert.ok(figure.matches('figure.figure--pair'));
  assert.equal(figure.querySelectorAll('img').length, 2);
  assert.equal(figure.querySelectorAll('figcaption').length, 1);
  assert.match(figure.querySelector('figcaption').textContent, /Photos: Katrina Puke \/ Calle Libre/);
  for (const image of figure.querySelectorAll('img')) {
    assert.ok(image.getAttribute('alt'));
    assert.match(image.getAttribute('src'), /\.webp$/);
    assert.match(image.getAttribute('sizes'), /min-width: 40rem/);
  }
});
