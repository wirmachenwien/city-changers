import { captureReadingPosition, restoreReadingPosition, type ReadingPosition } from './reading-position.ts';

type Navigate = (href: string, options: { sourceElement: Element; info: { readingEdition: true } }) => Promise<void>;
const initialized = new WeakSet<Document>();

interface SwapEvent extends Event {
  newDocument: Document;
  navigationType: string;
  info?: { readingEdition?: boolean };
  sourceElement?: Element;
}

// Only switches between German editions opt into client navigation.
export function initLanguageEdition(navigate: Navigate): void {
  if (!initialized.has(document)) {
    initialized.add(document);
    let restore: { position: ReadingPosition; focusId?: string; drawer: boolean; drawerScroll: number } | undefined;
    document.addEventListener('click', event => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a, area');
      if (!link) return;
      link.setAttribute('data-astro-reload', '');
      if (!link.hasAttribute('data-reading-edition') || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const trigger = document.getElementById('head-language-toggle');
      if (!trigger) return;
      event.preventDefault();
      const url = new URL(link.href);
      url.search = location.search;
      void navigate(url.href, { sourceElement: trigger, info: { readingEdition: true } })
        .catch(() => location.assign(url.href));
    }, true);
    document.addEventListener('submit', event => {
      (event.target as Element | null)?.closest('form')?.setAttribute('data-astro-reload', '');
    }, true);
    document.addEventListener('astro:before-swap', event => {
      const swap = event as SwapEvent;
      // Carry the active theme through the synchronous swap, including when
      // storage is blocked. Never expose a frame in the wrong color scheme.
      const theme = document.documentElement.dataset.theme;
      if (theme) swap.newDocument.documentElement.dataset.theme = theme;
      if (swap.info?.readingEdition && document.body.dataset.editionPage === swap.newDocument.body.dataset.editionPage) {
        restore = { position: captureReadingPosition(swap.sourceElement),
          focusId: swap.sourceElement?.id,
          drawer: document.body.classList.contains('drawer-open'),
          drawerScroll: document.querySelector('.drawer-inner')?.scrollTop ?? 0 };
        const details = [...document.querySelectorAll<HTMLDetailsElement>('main details')];
        swap.newDocument.querySelectorAll<HTMLDetailsElement>('main details').forEach((detail, index) => {
          detail.open = details[index]?.open ?? detail.open;
        });
      } else restore = undefined; // Back/Forward uses Astro's history scroll restoration.
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    document.addEventListener('astro:after-swap', () => {
      if (!restore) return;
      const state = restore;
      restore = undefined;
      if (state.drawer) {
        document.body.classList.add('drawer-open', 'drawer-restored');
        document.querySelector('[data-drawer]')?.removeAttribute('hidden');
        document.querySelector('[data-drawer-backdrop]')?.removeAttribute('hidden');
        document.querySelectorAll('[data-drawer-toggle]').forEach(toggle => toggle.setAttribute('aria-expanded', 'true'));
        document.querySelectorAll('.shell, .site-footer, .brand, .site-head-tools').forEach(node => node.setAttribute('inert', ''));
        const inner = document.querySelector('.drawer-inner');
        if (inner) inner.scrollTop = state.drawerScroll;
        // Do not replay the menu's entrance animation during a reading toggle.
        document.querySelectorAll<HTMLElement>('.drawer, .drawer-toggle-float, .theme-toggle--float')
          .forEach(node => { node.style.animation = 'none'; });
      }
      // All synchronous page enhancements (including audio and details) finish
      // before measuring the replacement text, still before the next paint.
      queueMicrotask(() => {
        restoreReadingPosition(state.position);
        if (state.focusId) document.getElementById(state.focusId)?.focus({ preventScroll: true });
      });
    });
  }
  for (const input of document.querySelectorAll<HTMLInputElement>('[data-simple-language]')) {
    if (input.dataset.wired) continue;
    input.dataset.wired = 'true';
    const sync = () => { input.checked = input.defaultChecked; };
    sync();
    window.addEventListener('pageshow', sync);
    document.addEventListener('astro:before-swap', () => window.removeEventListener('pageshow', sync), { once: true });
    input.addEventListener('change', async () => {
      const target = input.checked ? input.dataset.simpleUrl : input.dataset.standardUrl;
      if (!target) return;
      const url = new URL(target, location.href);
      // Keep a search query when changing the reading edition of a search page.
      url.search = location.search;
      if (url.origin !== location.origin) { sync(); return; }
      const inputs = [...document.querySelectorAll<HTMLInputElement>('[data-simple-language]')];
      const status = input.closest('.language-edition')?.querySelector('[data-edition-status]');
      const main = document.querySelector('main');
      inputs.forEach(control => { control.checked = input.checked; control.disabled = true; });
      if (status) status.textContent = 'Die andere Fassung wird geladen.';
      main?.setAttribute('aria-busy', 'true');
      try {
        await navigate(url.href, { sourceElement: input, info: { readingEdition: true } });
      } catch {
        if (status) status.textContent = 'Die Fassung konnte nicht geladen werden. Bitte versuche es noch einmal.';
      } finally {
        inputs.forEach(control => { control.disabled = false; control.checked = control.defaultChecked; });
        main?.removeAttribute('aria-busy');
      }
    });
    const label = input.closest<HTMLElement>('label');
    if (label) label.hidden = false;
  }
}
