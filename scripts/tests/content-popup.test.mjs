import test from 'node:test';
import assert from 'node:assert/strict';
import { bindContentPopup } from '../../src/scripts/content-popup.ts';

function environment() {
  class Events {
    listeners = new Map();
    addEventListener(name, callback) {
      const callbacks = this.listeners.get(name) ?? new Set();
      callbacks.add(callback);
      this.listeners.set(name, callbacks);
    }
    removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
    emit(name, event = {}) {
      for (const callback of [...(this.listeners.get(name) ?? [])]) callback({ preventDefault() {}, ...event });
    }
  }
  class Element extends Events {
    children = [];
    attributes = new Map();
    style = {};
    offsetWidth = 44;
    isConnected = false;
    rect = { top: 250.25, bottom: 278.25, left: 100, right: 200, width: 100, height: 28 };
    constructor(tagName = 'div') { super(); this.tagName = tagName; }
    get classList() {
      return { remove: name => { this.className = this.className.split(/\s+/).filter(value => value !== name).join(' '); } };
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    append(...nodes) {
      for (const node of nodes) {
        this.children.push(node);
        if (node instanceof Element) { node.parent = this; node.isConnected = true; }
      }
    }
    remove() {
      this.isConnected = false;
      if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    }
    contains(node) { return node === this || this.children.some(child => child instanceof Element && child.contains(node)); }
    focus() { document.activeElement = this; }
    closest() { return this.column ?? null; }
    getBoundingClientRect() {
      const limit = Number(this.style.maxInlineSize?.match(/, ([\d.]+)px/)?.[1] ?? 320);
      return this.className?.split(' ').includes('content-popup') ? { width: Math.min(320, limit), height: 120 } : this.rect;
    }
  }
  const document = Object.assign(new Events(), {
    body: new Element('body'),
    documentElement: { clientWidth: 800, clientHeight: 600 },
    createElement: tagName => new Element(tagName),
    querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 100.25 }) }),
  });
  const window = new Events();
  const frames = new Map();
  let nextFrame = 0;
  const globals = {
    window, document, Node: Element,
    getComputedStyle: () => ({ inlineSize: '44px', insetInlineEnd: '-18px', insetBlockStart: '-18px' }),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const original = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  return {
    document, window, frames,
    trigger: (describedBy, action, interactive, selectableTrigger, navigateOnClick) => {
      const trigger = new Element('button');
      trigger.setAttribute('title', 'Native duplicate');
      if (describedBy) trigger.setAttribute('aria-describedby', describedBy);
      document.body.append(trigger);
      bindContentPopup(trigger, { content: () => 'Definition', label: 'Term', closeLabel: 'Close', action, interactive, selectableTrigger, navigateOnClick });
      return trigger;
    },
    popup: () => document.body.children.find(child => child.className?.split(' ').includes('content-popup')),
    popups: () => document.body.children.filter(child => child.className?.split(' ').includes('content-popup')),
    flush: () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback()); },
    cleanup: () => {
      document.emit('keydown', { key: 'Escape' });
      for (const child of [...document.body.children]) {
        if (child.className?.split(' ').includes('content-popup')) child.children[0].emit('click');
      }
      for (const [key, descriptor] of original) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    },
  };
}

test('glossary previews preserve native navigation for clicks, keyboard activation and modified clicks', () => {
  const env = environment();
  try {
    const trigger = env.trigger(undefined, undefined, false, true, true);
    assert.equal(trigger.getAttribute('aria-haspopup'), null, 'the link does not claim to activate a dialog');
    for (const event of [{ detail: 1 }, { detail: 0 }, { detail: 1, metaKey: true }, { detail: 1, ctrlKey: true }, { detail: 1, shiftKey: true }, { detail: 1, pointerType: 'touch' }]) {
      let prevented = false;
      trigger.emit('click', { ...event, preventDefault: () => { prevented = true; } });
      assert.equal(prevented, false, 'link activation retains the browser default');
      assert.equal(env.popup(), undefined, 'clicks do not create a pinned popup');
    }
    trigger.emit('focus');
    assert.equal(env.popup().getAttribute('role'), 'tooltip');
    assert.notEqual(env.document.activeElement, env.popup().children[0], 'focus is not moved into the preview');
    env.document.emit('keydown', { key: 'Escape' });
    assert.equal(env.popup(), undefined);
    env.window.getSelection = () => null;
    trigger.emit('pointerenter', { pointerType: 'mouse', buttons: 0 });
    assert.ok(env.popup(), 'hover still previews definitions');
    let prevented = false;
    trigger.emit('click', { detail: 1, preventDefault: () => { prevented = true; } });
    assert.equal(prevented, false, 'an open hover preview does not intercept navigation');
    assert.equal(env.popup().children[0].hidden, true, 'click does not pin the preview');
  } finally { env.cleanup(); }
});

test('selectable triggers ignore selection gestures but retain keyboard and touch activation', () => {
  const env = environment();
  try {
    const trigger = env.trigger(undefined, undefined, false, true);
    let selected = false;
    env.window.getSelection = () => ({ isCollapsed: !selected, containsNode: node => node === trigger });
    trigger.emit('pointerenter', { pointerType: 'mouse', buttons: 1 });
    assert.equal(env.popup(), undefined, 'dragging across a term does not preview it');
    trigger.emit('pointerenter', { pointerType: 'mouse', buttons: 0 });
    assert.ok(env.popup(), 'ordinary hover still previews');
    selected = true;
    trigger.emit('click', { detail: 2 });
    assert.equal(env.popup(), undefined, 'selecting a word dismisses its unpinned preview');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    trigger.emit('pointerenter', { pointerType: 'mouse', buttons: 0 });
    trigger.emit('click', { detail: 1 });
    assert.equal(env.popup(), undefined, 'partial or full selection does not pin a popup');
    trigger.emit('click', { detail: 0 });
    assert.equal(trigger.getAttribute('aria-expanded'), 'true', 'keyboard activation works even with a selection');
    env.popup().children[0].emit('click');
    selected = false;
    trigger.emit('pointerenter', { pointerType: 'touch', buttons: 0 });
    assert.equal(env.popup(), undefined);
    trigger.emit('click', { detail: 1, pointerType: 'touch' });
    assert.equal(trigger.getAttribute('aria-expanded'), 'true', 'a normal touch tap opens the popup');
  } finally { env.cleanup(); }
});

test('selection elsewhere does not block a selectable trigger or close a pinned popup', () => {
  const env = environment();
  try {
    const trigger = env.trigger(undefined, undefined, false, true);
    let intersects = false;
    env.window.getSelection = () => ({ isCollapsed: false, containsNode: () => intersects });
    trigger.emit('click', { detail: 1 });
    const popup = env.popup();
    assert.ok(popup);
    intersects = true;
    trigger.emit('click', { detail: 1 });
    assert.equal(env.popup(), popup, 'selection does not toggle an already pinned popup');
  } finally { env.cleanup(); }
});

test('definition links use dialog semantics and stay open when keyboard focus enters', () => {
  const env = environment();
  try {
    const trigger = env.trigger(undefined, undefined, true);
    trigger.emit('pointerenter', { pointerType: 'mouse' });
    const popup = env.popup();
    assert.equal(popup.getAttribute('role'), 'dialog');
    assert.equal(popup.getAttribute('aria-label'), 'Term');
    assert.equal(trigger.getAttribute('aria-controls'), popup.id);
    assert.equal(trigger.getAttribute('aria-describedby'), null);
    env.document.activeElement = 'download-link';
    popup.emit('focusin');
    assert.equal(popup.children[0].hidden, false);
    assert.equal(env.document.activeElement, 'download-link', 'pinning preserves focus on the link');
    popup.emit('pointerleave');
    assert.equal(env.popup(), popup);
  } finally { env.cleanup(); }
});

test('pinned popup follows the trigger precisely and remains open offscreen without sticking', () => {
  const env = environment();
  try {
    const trigger = env.trigger();
    trigger.emit('click');
    assert.equal(trigger.getAttribute('title'), null);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(env.popup().getAttribute('role'), 'dialog');
    assert.equal(env.popup().style.top, '278.25px');
    trigger.rect.top -= 20.5;
    trigger.rect.bottom -= 20.5;
    env.window.emit('scroll');
    env.window.emit('scroll');
    assert.equal(env.frames.size, 1);
    env.flush();
    assert.equal(env.popup().style.top, '257.75px');
    trigger.rect.top = 73.25;
    trigger.rect.bottom = 101.25;
    env.window.emit('scroll');
    env.flush();
    assert.ok(env.popup(), 'one visible pixel keeps the popup open');
    trigger.rect.top = 72.25;
    trigger.rect.bottom = 100.25;
    env.window.emit('scroll');
    env.flush();
    assert.ok(env.popup(), 'pinned popup stays open behind the navbar');
    assert.equal(env.popup().style.top, '100.25px', 'popup follows the trigger instead of clamping to the navbar');
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    trigger.rect.top = -250;
    trigger.rect.bottom = -222;
    env.window.emit('scroll');
    env.flush();
    assert.ok(env.popup(), 'pinned popup survives scrolling fully offscreen');
    assert.equal(env.popup().style.top, '-222px');
    trigger.rect.top = 250.25;
    trigger.rect.bottom = 278.25;
    env.window.emit('scroll');
    env.flush();
    assert.equal(env.popup().style.top, '278.25px', 'scrolling back restores the original position');
  } finally { env.cleanup(); }
});

test('hover previews have no close button, are hoverable, and dismiss on leave', async () => {
  const env = environment();
  try {
    const trigger = env.trigger('original-note');
    trigger.emit('pointerenter', { pointerType: 'mouse' });
    const popup = env.popup();
    assert.equal(popup.getAttribute('role'), 'tooltip');
    assert.equal(popup.children[0].hidden, true);
    assert.match(trigger.getAttribute('aria-describedby'), /^original-note content-popup-/);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    trigger.emit('pointerleave');
    popup.emit('pointerenter');
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(env.popup(), popup, 'moving onto the tooltip keeps it readable');
    popup.emit('pointerleave');
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(env.popup(), undefined);
    assert.equal(trigger.getAttribute('aria-describedby'), 'original-note');
    trigger.emit('pointerenter', { pointerType: 'touch' });
    assert.equal(env.popup(), undefined, 'touch does not produce a hover preview');
  } finally { env.cleanup(); }
});

test('hover previews, first click pins in place, and second click closes', async () => {
  const env = environment();
  try {
    const trigger = env.trigger();
    trigger.emit('pointerenter', { pointerType: 'mouse' });
    const popup = env.popup();
    popup.className += ' drawn-host drawn-ready';
    trigger.emit('pointerleave'); // A pending hover-dismiss timer must be cancelled by pinning.
    trigger.emit('click');
    assert.equal(env.popup(), popup);
    assert.equal(popup.isConnected, true);
    assert.ok(popup.className.includes('drawn-ready'), 'pinning preserves existing decoration');
    assert.ok(!popup.className.includes('content-popup--preview'));
    assert.equal(trigger.getAttribute('aria-describedby'), null);
    const pinned = env.popup();
    assert.equal(pinned.getAttribute('role'), 'dialog');
    assert.equal(pinned.children[0].hidden, false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    trigger.emit('pointerleave');
    pinned.emit('pointerleave');
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(env.popup(), pinned, 'pinned popup persists after leaving');
    const second = env.trigger();
    second.emit('pointerenter', { pointerType: 'mouse' });
    assert.equal(env.popup(), pinned, 'hovering another term does not replace a pinned popup');
    trigger.emit('click');
    assert.equal(pinned.isConnected, false, 'clicking a pinned trigger closes it');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(trigger.getAttribute('aria-controls'), null);
  } finally { env.cleanup(); }
});

test('hover and click-opened popups reserve identical corner space on both sides', () => {
  const env = environment();
  try {
    for (const left of [0, 750]) {
      const trigger = env.trigger();
      trigger.rect = { top: 550, bottom: 578, left, right: left + 40, width: 40, height: 28 };
      trigger.emit('pointerenter', { pointerType: 'mouse' });
      const preview = { ...env.popup().style };
      assert.equal(preview.left, left === 0 ? '26px' : '454px');
      trigger.emit('click');
      assert.deepEqual(env.popup().style, preview, 'the close pebble preserves the preview geometry');
      env.popup().children[0].emit('click');
    }
  } finally { env.cleanup(); }
});

test('pinned popups close through their own trigger or X, without dismissing other pinned popups', () => {
  const env = environment();
  try {
    const first = env.trigger();
    const second = env.trigger();
    first.emit('click');
    const oldPopup = env.popup();
    second.emit('click');
    assert.equal(oldPopup.isConnected, true);
    assert.equal(first.getAttribute('aria-expanded'), 'true');
    assert.equal(env.popups().length, 2);
    let secondPopup = env.popups()[1];
    second.emit('click');
    assert.equal(env.popups().length, 1, 'repeated trigger activation closes its popup');
    assert.equal(secondPopup.isConnected, false);
    assert.equal(oldPopup.isConnected, true);
    second.emit('click');
    assert.equal(env.popups().length, 2, 'the trigger can reopen its popup');
    secondPopup = env.popups()[1];
    env.document.emit('keydown', { key: 'Escape' });
    assert.equal(env.popups().length, 2);
    env.document.emit('pointerdown', { target: env.document.body });
    assert.equal(env.popups().length, 2);
    env.document.emit('focusin', { target: second });
    assert.equal(env.popups().length, 2);
    oldPopup.children[0].emit('click');
    assert.equal(first.getAttribute('aria-expanded'), 'false');
    assert.equal(env.document.activeElement, first);
    assert.equal(secondPopup.isConnected, true);
    assert.equal(env.popups().length, 1);
    secondPopup.children[0].emit('click');
    assert.equal(env.popups().length, 0);
    assert.equal(env.document.activeElement, second);
  } finally { env.cleanup(); }
});

test('footnote navigation actions are labelled native links, including in hover cards', () => {
  const env = environment();
  try {
    const trigger = env.trigger('note-1', { href: '#listed-note-1', label: 'Jump to footnote' });
    trigger.emit('pointerenter', { pointerType: 'mouse' });
    const popup = env.popup();
    assert.equal(popup.getAttribute('role'), 'dialog', 'interactive hover cards are not ARIA tooltips');
    assert.equal(popup.children[0].hidden, true);
    const jump = popup.children[1].children.at(-1);
    assert.equal(jump.tagName, 'a');
    assert.equal(jump.href, '#listed-note-1');
    assert.equal(jump.getAttribute('aria-label'), 'Jump to footnote');
    trigger.emit('click');
    assert.equal(env.popup(), popup);
    const pinned = env.popup();
    assert.equal(pinned.children[0].hidden, false);
    const pinnedJump = pinned.children[1].children.at(-1);
    assert.equal(pinnedJump, jump, 'pinning preserves the existing navigation action');
    assert.equal(pinnedJump.href, '#listed-note-1');
    assert.equal(pinnedJump.getAttribute('aria-label'), 'Jump to footnote');
  } finally { env.cleanup(); }
});

test('popup flips above and clamps to viewport edges without covering the navbar', () => {
  const env = environment();
  try {
    const trigger = env.trigger();
    trigger.rect = { top: 550, bottom: 578, left: 750, right: 790, width: 40, height: 28 };
    trigger.emit('click');
    assert.equal(env.popup().style.top, '430px');
    assert.equal(env.popup().style.left, '454px');
    assert.equal(env.popup().style.maxBlockSize, '465.75px');
    env.popup().children[0].emit('click');
    assert.equal(env.popup(), undefined);
    assert.equal(env.document.activeElement, trigger);
  } finally { env.cleanup(); }
});

test('popup boxes align with the reading column edges without extra inset', () => {
  const env = environment();
  try {
    for (const left of [170, 580]) {
      const trigger = env.trigger();
      trigger.column = { getBoundingClientRect: () => ({ left: 160, right: 620 }) };
      trigger.rect = { top: 250, bottom: 278, left, right: left + 20, width: 20, height: 28 };
      trigger.emit('pointerenter', { pointerType: 'mouse' });
      const popup = env.popup();
      const x = parseFloat(popup.style.left);
      assert.ok(x >= 160);
      assert.ok(x + popup.getBoundingClientRect().width <= 620);
      assert.equal(x, left === 170 ? 170 : 300);
      const preview = { ...popup.style };
      trigger.emit('click');
      assert.equal(popup.isConnected, true);
      assert.equal(env.popup(), popup);
      assert.deepEqual(env.popup().style, preview);
      env.popup().children[0].emit('click');
    }
  } finally { env.cleanup(); }
});

test('narrow columns shrink the popup, including after a pinned layout change', () => {
  const env = environment();
  try {
    const trigger = env.trigger();
    let right = 620;
    trigger.column = { getBoundingClientRect: () => ({ left: 160, right }) };
    trigger.emit('click');
    right = 400;
    env.window.emit('resize');
    env.flush();
    const popup = env.popup();
    assert.equal(popup.style.maxInlineSize, 'min(20rem, 240px)');
    assert.equal(popup.style.left, '160px');
    assert.equal(popup.getBoundingClientRect().width, 240);
  } finally { env.cleanup(); }
});
