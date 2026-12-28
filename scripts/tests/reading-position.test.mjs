import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { captureReadingPosition, restoreReadingPosition } from '../../src/scripts/reading-position.ts';

function fixture(run) {
  const { document, window } = parseHTML('<html><body><header class="site-head"></header><main><h1>Title</h1><h2>First section</h2><h2>Second section</h2></main><footer class="site-footer"></footer></body></html>');
  const state = { tops: [150, 400, 1000], mainEnd: 2000, footer: 2100, scroll: 600 };
  Object.defineProperties(window, {
    scrollY: { get: () => state.scroll, configurable: true },
    scrollX: { value: 0, configurable: true },
    innerHeight: { value: 800, configurable: true },
    scrollTo: { value: ({ top }) => { state.scroll = top; }, configurable: true },
  });
  document.querySelector('header').getBoundingClientRect = () => ({ bottom: 84 });
  [...document.querySelectorAll('h1,h2')].forEach((heading, index) => {
    heading.getClientRects = () => [{}];
    heading.getBoundingClientRect = () => ({ top: state.tops[index] - state.scroll });
  });
  document.querySelector('main').getBoundingClientRect = () => ({ bottom: state.mainEnd - state.scroll });
  document.querySelector('footer').getBoundingClientRect = () => ({ top: state.footer - state.scroll });
  const globals = { document, window };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  try { run(state); }
  finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test('header language switch preserves scroll when section lengths change', () => fixture(state => {
  const position = captureReadingPosition();
  state.tops = [150, 500, 1500];
  state.scroll = 0; // The router resets scrolling before our restoration.
  restoreReadingPosition(position);
  assert.equal(state.scroll, 600, 'restore the exact offset, not a section-relative position');
}));

test('top of page remains at the top', () => fixture(state => {
  state.scroll = 0;
  const position = captureReadingPosition();
  state.tops = [180, 700, 1800];
  restoreReadingPosition(position);
  assert.equal(state.scroll, 0);
}));

test('footer dropdown remains in position when the article grows', () => fixture(state => {
  state.scroll = 1800;
  const position = captureReadingPosition(document.querySelector('.site-footer'));
  assert.equal(position.footerTop, 300);
  state.footer = 2700;
  restoreReadingPosition(position);
  assert.equal(state.scroll, 2400);
}));

test('a visible footer does not change the scroll strategy for a header switch', () => fixture(state => {
  state.scroll = 1800;
  const position = captureReadingPosition();
  assert.equal(position.footerTop, undefined);
  state.footer = 2700;
  restoreReadingPosition(position);
  assert.equal(state.scroll, 1800);
}));

test('footer stays anchored when the article becomes shorter', () => fixture(state => {
  state.scroll = 1800;
  const position = captureReadingPosition(document.querySelector('.site-footer'));
  state.footer = 1700;
  restoreReadingPosition(position);
  assert.equal(state.scroll, 1400);
}));
