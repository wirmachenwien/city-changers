// DOM/animation stubs only. No browser is launched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: 'custom' });
let initSlides;
try { ({ initSlides } = await server.ssrLoadModule('/src/scripts/slides.ts')); }
finally { await server.close(); }

const settle = () => new Promise(resolve => setImmediate(resolve));

function environment({ reduced = true } = {}) {
  const { document, window: dom } = parseHTML(`<html lang="en"><body><div data-slides>
    <div class="slide-stage">${[0, 1, 2].map(i => `<figure><div><img alt="Photo ${i}" loading="lazy"></div><figcaption>Caption ${i}</figcaption></figure>`).join('')}</div>
    <button data-slide-prev>Previous</button><span data-slide-count></span><button data-slide-next>Next</button><span data-slide-status></span>
  </div></body></html>`);
  const root = document.querySelector('[data-slides]');
  const stage = root.querySelector('.slide-stage');
  const slides = [...stage.children];
  const deferred = slides.map(() => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; });
  const calls = [0, 0, 0];
  slides.forEach((slide, index) => {
    slide.querySelector('img').decode = () => { calls[index]++; return deferred[index].promise; };
    slide.getBoundingClientRect = () => ({ height: 200 + index * 50 });
  });
  stage.getBoundingClientRect = () => ({ height: 200 });
  const animations = [];
  for (const element of [stage, ...slides]) element.animate = (frames, options) => {
    let finish;
    const animation = { frames, options, cancelled: false, finished: new Promise(resolve => { finish = resolve; }),
      cancel() { this.cancelled = true; finish(); } };
    animations.push(animation);
    return animation;
  };
  let onMotionChange, onVisibility;
  const media = { matches: reduced, addEventListener: (_, callback) => { onMotionChange = callback; }, removeEventListener() {} };
  const globals = { document, window: { matchMedia: () => media }, IntersectionObserver: class {
    constructor(callback) { onVisibility = callback; }
    observe() {}
    disconnect() {}
  } };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  return { document, dom, root, stage, slides, deferred, calls, animations,
    next: () => root.querySelector('[data-slide-next]').click(),
    prev: () => root.querySelector('[data-slide-prev]').click(),
    visible: () => onVisibility([{ isIntersecting: true }]),
    reduce: () => { media.matches = true; onMotionChange(); },
    cleanup() {
      document.dispatchEvent(new dom.Event('astro:before-swap'));
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    } };
}

test('carousel keeps the current image and caption until the next image is decoded', async () => {
  const env = environment();
  try {
    initSlides(); initSlides();
    env.next();
    assert.equal(env.slides[0].dataset.active, 'true');
    assert.equal(env.document.querySelector('[data-slide-count]').textContent, '1 / 3');
    assert.equal(env.root.hasAttribute('data-loading'), true);
    assert.equal(env.stage.getAttribute('aria-busy'), 'true');
    assert.equal(env.calls[1], 1, 'initialization does not double-wire navigation');
    env.deferred[1].resolve(); await settle();
    assert.equal(env.slides[1].dataset.active, 'true');
    assert.equal(env.slides[0].hasAttribute('inert'), true);
    assert.equal(env.document.querySelector('[data-slide-count]').textContent, '2 / 3');
    assert.equal(env.root.hasAttribute('data-loading'), false);
    assert.equal(env.animations.length, 0, 'reduced motion switches without animation');
  } finally { env.cleanup(); }
});

test('carousel preloads only the next image when it approaches the viewport', () => {
  const env = environment();
  try {
    initSlides();
    assert.deepEqual(env.calls, [0, 0, 0]);
    env.visible();
    assert.deepEqual(env.calls, [0, 1, 0]);
  } finally { env.cleanup(); }
});

test('decoded slides crossfade with a small directional motion and a smooth height change', async () => {
  const env = environment({ reduced: false });
  try {
    initSlides(); env.next();
    env.deferred[1].resolve(); await settle();
    assert.equal(env.animations.length, 3);
    assert.match(env.animations[0].frames[0].transform, /8px/);
    assert.deepEqual(env.animations[2].frames, [{ height: '200px' }, { height: '250px' }]);
    assert.equal(env.slides[0].hasAttribute('data-leaving'), true);
    env.reduce();
    assert.ok(env.animations.every(animation => animation.cancelled));
    assert.equal(env.slides[0].hasAttribute('data-leaving'), false);
    assert.equal(env.root.hasAttribute('data-transitioning'), false);
    assert.equal(env.stage.style.height, '');
  } finally { env.cleanup(); }
});

test('rapid navigation cannot reveal an older request after a newer image has loaded', async () => {
  const env = environment();
  try {
    initSlides(); env.next(); env.next();
    env.deferred[2].resolve(); await settle();
    assert.equal(env.slides[2].dataset.active, 'true');
    env.deferred[1].resolve(); await settle();
    assert.equal(env.slides[2].dataset.active, 'true');
  } finally { env.cleanup(); }
});

test('a failed image leaves the previous slide visible and announces the error', async () => {
  const env = environment();
  try {
    initSlides(); env.next();
    env.deferred[1].reject(new Error('Offline')); await settle();
    assert.equal(env.slides[0].dataset.active, 'true');
    assert.equal(env.root.hasAttribute('data-loading'), false);
    assert.match(env.document.querySelector('[data-slide-status]').textContent, /could not be loaded/);
  } finally { env.cleanup(); }
});
