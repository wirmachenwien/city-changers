import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { parseHTML } from 'linkedom';

// Exercise the real event handlers with DOM/storage/layout stubs. Transpile
// locally so Node need not resolve Astro's extensionless TypeScript imports.
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const script = compile('../../src/scripts/bookmarks.ts');
const titles = compile('../../src/lib/bookmark-title.ts');

function environment({ hash = '', touch = false, generated = false, saved = {}, component = '', deferFrame = false } = {}) {
  const { document, HTMLElement, Event } = parseHTML(`<html lang="en"><body>
    <main><h1>Chapter</h1><div data-bookmark-gutter><div class="bookmark-actions">
      <button data-bookmark-add><svg></svg></button>
      <a data-bookmark-feedback title="Feedback geben" href="/book/de/feedback.html?page_title=Chapter"></a>
    </div></div>
    <div data-prose><p id="first" data-passage="p-first">First paragraph</p><p id="second" data-passage="p-second">Second paragraph</p></div></main>
    <aside data-bookmark-nav><ul data-bookmark-list></ul></aside></body></html>`);
  const path = '/book/02-superblocks.html';
  const anchor = generated ? 'bm-test-1' : 'first';
  if (generated) document.getElementById('first').removeAttribute('id');
  if (component) document.querySelector('[data-prose]').insertAdjacentHTML('beforeend', component);
  const storage = new Map([['toolbox.bookmarks', JSON.stringify([
    { page: path, url: `${path}#${anchor}`, anchor, title: 'Chapter', excerpt: 'First paragraph', ...saved },
  ])]]);
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const location = { pathname: path, hash, href: `https://example.org${path}${hash}` };
  const scrolls = [];
  const windowEvents = new Map();
  const changes = new Map();
  const media = {
    matches: touch,
    addEventListener(name, callback, options) {
      assert.equal(name, 'change');
      changes.set(callback, options?.once);
    },
    change(matches) {
      if (matches === this.matches) return;
      this.matches = matches;
      for (const [callback, once] of [...changes]) {
        if (once) changes.delete(callback);
        callback({ matches });
      }
      flush();
    },
  };
  const window = {
    scrollY: 0,
    scrollTo: value => scrolls.push(value),
    matchMedia: () => media,
    addEventListener: (name, handler) => windowEvents.set(name, handler),
  };
  HTMLElement.prototype.getBoundingClientRect = function () {
    const top = this.id === anchor ? 100 : this.id === 'second' ? 200 : 0;
    const width = this.hasAttribute('data-prose') ? 700 : 900;
    return { top, bottom: top + 80, left: 0, right: width, width, height: 80 };
  };
  const pending = document.querySelector('[data-bookmark-add]');
  let active = null;
  let keyboard = false;
  Object.defineProperty(document, 'activeElement', { get: () => active });
  const matches = pending.matches.bind(pending);
  pending.matches = selector => selector === ':focus-visible' ? active === pending && keyboard : matches(selector);
  const exports = {};
  const titleExports = {};
  runInNewContext(titles, { document, exports: titleExports });
  const imports = {
    '../lib/site': { DEFAULT_LANG: 'en' },
    '../data/locales': { languages: ['en', 'de', 'sl'] },
    '../lib/i18n': { t: (_lang, _key, fallback) => fallback },
    '../lib/icons.ts': { iconSvg: () => '<svg class="icon"></svg>' },
    '../lib/bookmark-title': titleExports,
  };
  const frames = new Map();
  let frameId = 0;
  function flush() {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback();
    }
  }
  runInNewContext(script, {
    exports, require: name => {
      assert.ok(name in imports, `Unexpected import: ${name}`);
      return imports[name];
    },
    document, HTMLElement, window, location, localStorage,
    sessionStorage: { getItem: () => null },
    getComputedStyle: () => ({ direction: 'ltr' }),
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    CustomEvent: Event, URL,
    history: { pushState: (_state, _title, url) => { location.hash = new URL(url, 'https://example.org').hash; } },
  });
  exports.initBookmarks();
  if (!deferFrame) flush();
  function event(target, type, properties = {}, delayed = false) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, properties);
    target.dispatchEvent(event);
    if (!delayed) flush();
  }
  return {
    document, pending, scrolls, event, media, window, location, flush,
    marks: () => JSON.parse(storage.get('toolbox.bookmarks')),
    pins: () => document.querySelectorAll('[data-bookmark-saved]').length,
    highlighted: () => document.querySelectorAll('.is-bookmark-target').length,
    move: (x, y) => event(document.querySelector('main'), 'mousemove', { clientX: x, clientY: y }),
    focus: (keyboardFocus = false) => { active = pending; keyboard = keyboardFocus; event(pending, 'focus'); },
    history: name => windowEvents.get(name)?.(),
  };
}

for (const action of ['scroll', 'fragment change']) {
  test(`a ${action} before the first frame cancels resume but keeps sidebar navigation`, () => {
    const env = environment({ hash: '#bm-test-1', generated: true, deferFrame: true });
    if (action === 'scroll') env.window.scrollY = 160;
    else env.location.hash = '#second';
    env.flush();
    assert.equal(env.scrolls.length, 0);
    const link = env.document.querySelector('[data-bookmark-list] a');
    link.href = new URL(link.getAttribute('href'), 'https://example.org').href;
    env.event(link, 'click');
    assert.equal(env.scrolls.length, 1);
    assert.equal(env.location.hash, '#bm-test-1');
  });
}

test('opening and navigating to a bookmark scrolls without highlighting it', () => {
  const env = environment({ hash: '#first' });
  assert.equal(env.pins(), 1);
  assert.equal(env.highlighted(), 0);
  assert.ok(env.scrolls.length);
  const count = env.scrolls.length;
  env.move(720, 110);
  assert.equal(env.highlighted(), 1);
  const link = env.document.querySelector('[data-bookmark-list] a');
  link.href = new URL(link.getAttribute('href'), 'https://example.org').href;
  env.event(link, 'click');
  assert.equal(env.scrolls.length, count + 1);
  assert.equal(env.highlighted(), 0);
  assert.equal(env.pins(), 1);
  env.history('hashchange');
  env.history('popstate');
  assert.equal(env.highlighted(), 0);
});

for (const [excerpt, component] of [
  ['Quote: A quieter street', '<blockquote><p>A quieter street</p></blockquote>'],
  ['Image: More trees', '<figure><img alt="Trees"><figcaption>More trees</figcaption></figure>'],
  ['Slideshow: Before and after', '<div data-slides aria-label="Before and after"><img alt="Before"></div>'],
  ['Table: Traffic', '<div class="drawn-scroll-shell"><div class="table-scroll"><table><caption>Traffic</caption></table></div></div>'],
]) {
  test(`legacy pin without a fragment is restored once: ${excerpt}`, () => {
    const env = environment({ generated: true, component, saved: { excerpt } });
    assert.equal(env.document.querySelector('[data-prose]').lastElementChild.id, 'bm-test-1');
    assert.equal(env.pins(), 1);
    env.history('resize');
    env.event(env.pending, 'keydown', { key: 'End' });
    assert.ok(env.pending.classList.contains('is-behind'));
    env.event(env.pending, 'click');
    assert.equal(env.marks().length, 1);
    assert.equal(env.pins(), 1);
  });
}

test('a saved passage key takes precedence over a stale excerpt after reordering', () => {
  const env = environment({ generated: true, saved: { passage: 'p-second' } });
  env.move(720, 210);
  assert.equal(env.pending.classList.contains('is-behind'), true);
  assert.equal(env.pins(), 1);
});

test('saving keeps the pin, but mouse focus does not latch the highlight', () => {
  const env = environment();
  assert.equal(env.pending.classList.contains('is-active'), false);
  env.move(720, 210);
  assert.equal(env.pending.classList.contains('is-active'), true);
  env.focus();
  env.event(env.pending, 'click');
  assert.equal(env.marks()[1].passage, 'p-second');
  assert.equal(env.pins(), 2);
  assert.equal(env.highlighted(), 1);
  env.move(300, 210);
  assert.equal(env.pending.classList.contains('is-active'), false);
  assert.equal(env.highlighted(), 0);
  assert.equal(env.pins(), 2);
  env.move(720, 210);
  assert.equal(env.pending.classList.contains('is-active'), true);
  assert.equal(env.highlighted(), 1);
  env.event(env.document.querySelector('main'), 'mouseleave');
  assert.equal(env.pending.classList.contains('is-active'), false);
  assert.equal(env.highlighted(), 0);
});

test('mobile taps do not activate the gutter or render stored bookmarks', () => {
  const env = environment({ touch: true });
  env.event(env.document.getElementById('second'), 'click');
  env.move(720, 210);
  assert.equal(env.pending.classList.contains('is-active'), false);
  assert.equal(env.highlighted(), 0);
  assert.equal(env.pins(), 0);
  assert.equal(env.document.querySelector('[data-bookmark-list] a'), null);
});

test('mobile resume restores a generated anchor without rendering pins or highlighting', () => {
  const env = environment({ hash: '#bm-test-1', touch: true, generated: true });
  assert.equal(env.document.getElementById('bm-test-1').textContent, 'First paragraph');
  assert.equal(env.scrolls[0].top, 84);
  assert.equal(env.pins(), 0);
  assert.equal(env.highlighted(), 0);
});

test('switching layouts enables the gutter once without repeating the initial scroll', () => {
  const env = environment({ hash: '#bm-test-1', touch: true, generated: true });
  assert.equal(env.scrolls.length, 1);
  env.media.change(false);
  assert.equal(env.pins(), 1);
  env.move(720, 210);
  assert.equal(env.highlighted(), 1);
  env.event(env.document.querySelector('main'), 'mousemove', { clientX: 720, clientY: 110 }, true);
  env.media.change(true);
  assert.equal(env.highlighted(), 0);
  assert.equal(env.pending.classList.contains('is-active'), false);
  env.media.change(false);
  assert.equal(env.scrolls.length, 1);
  // A duplicated gutter handler would advance twice.
  const link = env.document.querySelector('[data-bookmark-list] a');
  link.href = new URL(link.getAttribute('href'), 'https://example.org').href;
  env.event(link, 'click');
  assert.equal(env.scrolls.length, 2);
});

test('moving across the action stack cancels a queued frame and keeps the selected passage', () => {
  const env = environment();
  const link = env.document.querySelector('[data-bookmark-feedback]');
  env.move(720, 110);
  env.event(env.document.querySelector('main'), 'mousemove', { clientX: 720, clientY: 210 }, true);
  env.event(link.parentElement, 'mousemove', { clientX: 720, clientY: 195 });
  env.event(link, 'mousemove', { clientX: 720, clientY: 210 });
  assert.equal(new URL(link.href).searchParams.get('page_title'), 'Chapter');
  assert.equal(new URL(link.href).searchParams.get('passage'), 'p-first');
  assert.equal(new URL(link.href).searchParams.has('page_excerpt'), false);
  assert.ok(env.document.getElementById('first').classList.contains('is-bookmark-target'));
  env.event(link, 'keydown', { key: 'ArrowDown' });
  assert.equal(new URL(link.href).searchParams.get('passage'), 'p-second');
  assert.equal(env.pins(), 1);
});

for (const entry of ['feedback', 'gap']) {
  test(`entering the ${entry} preserves the keyboard-selected passage until aiming resumes`, () => {
    const env = environment();
    const link = env.document.querySelector('[data-bookmark-feedback]');
    env.focus(true);
    env.event(env.pending, 'keydown', { key: 'Home' });
    const label = link.getAttribute('aria-label');
    env.event(entry === 'gap' ? link.parentElement : link, 'mousemove', { clientX: 720, clientY: 210 });
    assert.equal(new URL(link.href).searchParams.get('passage'), 'p-first');
    assert.equal(link.getAttribute('aria-label'), label);
    assert.ok(env.document.getElementById('first').classList.contains('is-bookmark-target'));

    env.move(720, 210);
    assert.equal(new URL(link.href).searchParams.get('passage'), 'p-second');
  });
}

test('keyboard aiming still highlights the focused line and clears on blur', () => {
  const env = environment();
  env.focus(true);
  assert.equal(env.pending.classList.contains('is-active'), true);
  assert.equal(env.highlighted(), 1);
  env.event(env.pending, 'keydown', { key: 'ArrowDown' });
  assert.equal(env.highlighted(), 1);
  env.event(env.pending, 'blur');
  assert.equal(env.pending.classList.contains('is-active'), false);
  assert.equal(env.highlighted(), 0);
});
