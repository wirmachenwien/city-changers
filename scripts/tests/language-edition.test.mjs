import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { initLanguageEdition } from '../../src/scripts/language-edition.ts';

async function fixture(run) {
  const { document, window } = parseHTML(`<html><body><main></main>
    <details class="head-language"><summary id="head-language-toggle">Languages</summary>
      <a href="https://example.test/sl/search.html">Slovenščina</a>
    </details>
    <select id="foot-language"><option selected value="/search.html">English</option></select>
  </body></html>`);
  const select = document.querySelector('select');
  const location = new URL('https://example.test/de/search.html?query=Straße');
  const globals = { document, window, location,
    KeyboardEvent: class extends window.Event { constructor(type, options) { super(type); this.key = options.key; } } };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  try { await run({ document, window, select, location }); }
  finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test('header and native dropdown preserve the query and request reading-position restoration', async () => {
  await fixture(({ document, window, select }) => {
    const calls = [];
    const change = initLanguageEdition(async (href, options) => calls.push({ url: new URL(href), ...options }));
    const link = document.querySelector('a');
    const click = ctrlKey => link.dispatchEvent(Object.assign(new window.Event('click', { bubbles: true, cancelable: true }), { button: 0, ctrlKey }));
    click(true);
    assert.equal(calls.length, 0);
    click(false);
    change(select);
    assert.deepEqual(calls.map(call => call.url.pathname), ['/sl/search.html', '/search.html']);
    assert.deepEqual(calls.map(call => call.sourceElement.id), ['head-language-toggle', 'foot-language']);
    for (const call of calls) {
      assert.equal(call.url.searchParams.get('query'), 'Straße');
      assert.equal(call.info.readingEdition, true);
    }
  });
});

test('ordinary links and forms opt out of client-side routing', async () => {
  await fixture(({ document, window }) => {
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
    await fixture(async ({ document, window, select }) => {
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
        <select id="foot-language"></select>
      </body></html>`).document;
      const details = document.createElement('details'); details.open = true;
      document.querySelector('main').append(details);
      initLanguageEdition(async () => {});
      const before = new window.Event('astro:before-swap');
      Object.assign(before, { newDocument, sourceElement: select, info: { readingEdition: true } });
      document.dispatchEvent(before);
      assert.equal(newDocument.documentElement.dataset.theme, 'dark');
      assert.equal(newDocument.querySelector('details').open, true);
      document.body.replaceWith(newDocument.body);
      const replacement = document.querySelector('select');
      let focused = false;
      replacement.focus = options => { focused = options.preventScroll; };
      document.querySelector('main').getBoundingClientRect = () => ({ bottom: 1500 });
      document.dispatchEvent(new window.Event('astro:after-swap'));
      await Promise.resolve();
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
