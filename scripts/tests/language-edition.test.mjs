import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { initLanguageEdition } from '../../src/scripts/language-edition.ts';

async function fixture(simple, query, run) {
  const { document, window } = parseHTML(`<html><body><main></main><div class="language-edition"><label hidden><input id="test-simple" type="checkbox" data-simple-language data-standard-url="/book/de/02-standard.html" data-simple-url="/book/de-x-einfach/02-simple.html" />Einfache Sprache</label><span data-edition-status></span></div></body></html>`);
  const input = document.querySelector('input');
  input.defaultChecked = simple;
  input.checked = !simple; // Simulate a browser-restored value from before Back.
  const location = { origin: 'https://example.test', href: `https://example.test/book/${simple ? 'de-x-einfach' : 'de'}/02.html${query}`, search: query };
  const globals = { document, window, location,
    KeyboardEvent: class extends window.Event { constructor(type, options) { super(type); this.key = options.key; } } };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  try { await run({ document, window, input, location }); }
  finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

for (const simple of [false, true]) {
  test(`German reading toggle ${simple ? 'disables' : 'enables'} simple language without reloading`, async () => {
    await fixture(simple, '?query=Straße', async ({ document, window, input, location }) => {
      const calls = [];
      let finish;
      const navigate = (href, options) => { calls.push({ href, options }); return new Promise(resolve => { finish = resolve; }); };
      initLanguageEdition(navigate);
      initLanguageEdition(navigate);
      assert.equal(input.checked, simple, 'URL-rendered state wins over restored form values');
      assert.equal(document.querySelector('label').hidden, false);
      input.checked = !simple;
      input.dispatchEvent(new window.Event('change'));
      assert.equal(calls.length, 1, 'reinitialization must not double-wire the checkbox');
      assert.ok(location.href.includes('/02.html'), 'document location is not assigned');
      const url = new URL(calls[0].href);
      assert.equal(url.pathname, simple ? '/book/de/02-standard.html' : '/book/de-x-einfach/02-simple.html');
      assert.equal(url.searchParams.get('query'), 'Straße');
      assert.equal(calls[0].options.info.readingEdition, true);
      assert.equal(calls[0].options.sourceElement, input);
      assert.equal(input.disabled, true);
      assert.equal(document.querySelector('main').getAttribute('aria-busy'), 'true');
      finish();
      await Promise.resolve();
      assert.equal(input.disabled, false);
      assert.equal(document.querySelector('main').hasAttribute('aria-busy'), false);
      window.dispatchEvent(new window.Event('pageshow'));
      assert.equal(input.checked, simple, 'Back restores the state matching the displayed edition');
    });
  });
}

test('failed client navigation keeps the current text and restores the toggle', async () => {
  await fixture(false, '', async ({ document, window, input, location }) => {
    const original = location.href;
    initLanguageEdition(async () => { throw new Error('Offline'); });
    input.checked = true;
    input.dispatchEvent(new window.Event('change'));
    await Promise.resolve();
    assert.equal(location.href, original);
    assert.equal(input.checked, false);
    assert.equal(input.disabled, false);
    assert.match(document.querySelector('[data-edition-status]').textContent, /nicht geladen/);
  });
});

test('ordinary links and forms opt out of client-side routing', async () => {
  await fixture(false, '', ({ document, window }) => {
    initLanguageEdition(async () => {});
    const link = document.createElement('a'); link.href = '/book/de/03.html';
    const form = document.createElement('form');
    document.body.append(link, form);
    link.dispatchEvent(new window.Event('click', { bubbles: true }));
    form.dispatchEvent(new window.Event('submit', { bubbles: true }));
    assert.equal(link.hasAttribute('data-astro-reload'), true);
    assert.equal(form.hasAttribute('data-astro-reload'), true);
  });
});

for (const drawer of [false, true]) {
  test(`client swap restores focus and scroll${drawer ? ', keeping the mobile menu open' : ''}`, async () => {
    await fixture(false, '', async ({ document, window, input }) => {
      let scrolled;
      Object.defineProperties(window, {
        scrollX: { value: 0, configurable: true },
        scrollY: { value: 420, configurable: true },
        innerHeight: { value: 800, configurable: true },
        scrollTo: { value: value => { scrolled = value; }, configurable: true },
      });
      document.querySelector('main').getBoundingClientRect = () => ({ bottom: 1000 });
      document.body.dataset.editionPage = 'book/02';
      document.documentElement.dataset.theme = 'dark';
      if (drawer) document.body.classList.add('drawer-open');
      const newDocument = parseHTML(`<html><body data-edition-page="book/02">
        <div class="shell"><main><details><summary>Details</summary>Text</details></main></div>
        <div data-drawer hidden><div class="drawer-inner"></div></div>
        <div data-drawer-backdrop hidden></div><button data-drawer-toggle aria-expanded="false"></button>
        <label hidden><input id="test-simple" type="checkbox" data-simple-language checked></label>
      </body></html>`).document;
      const details = document.createElement('details'); details.open = true;
      document.querySelector('main').append(details);
      initLanguageEdition(async () => {});
      const before = new window.Event('astro:before-swap');
      Object.assign(before, { newDocument, sourceElement: input, info: { readingEdition: true } });
      document.dispatchEvent(before);
      assert.equal(newDocument.documentElement.dataset.theme, 'dark');
      assert.equal(newDocument.querySelector('details').open, true);
      document.body.replaceWith(newDocument.body);
      const replacement = document.querySelector('input');
      replacement.defaultChecked = true;
      let focused = false;
      replacement.focus = options => { focused = options.preventScroll; };
      document.querySelector('main').getBoundingClientRect = () => ({ bottom: 1500 });
      initLanguageEdition(async () => {});
      document.dispatchEvent(new window.Event('astro:after-swap'));
      await Promise.resolve();
      assert.equal(replacement.checked, true);
      assert.equal(focused, true);
      assert.deepEqual(scrolled, { top: 420, left: 0, behavior: 'instant' });
      assert.equal(document.body.classList.contains('drawer-open'), drawer);
      if (drawer) {
        assert.equal(document.querySelector('[data-drawer]').hidden, false);
        assert.equal(document.querySelector('[data-drawer-toggle]').getAttribute('aria-expanded'), 'true');
        assert.equal(document.querySelector('.shell').hasAttribute('inert'), true);
      }
    });
  });
}
