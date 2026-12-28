import { captureReadingPosition, restoreReadingPosition, type ReadingPosition } from './reading-position.ts';

type Navigate = (href: string, options: { sourceElement: Element; info: { readingEdition: true } }) => Promise<void>;

interface SwapEvent extends Event {
  newDocument: Document;
  info?: { readingEdition?: boolean };
  sourceElement?: Element;
}

// Only same-page language switches opt into client navigation.
export function initLanguageEdition(navigate: Navigate) {
  function switchLanguage(target: string, sourceElement: Element) {
    const url = new URL(target, location.href);
    url.search = location.search;
    if (url.href === location.href) return;
    void navigate(url.href, { sourceElement, info: { readingEdition: true } }).catch(() => location.assign(url.href));
  }

  let restore: { position: ReadingPosition; focusId?: string; drawer: boolean; drawerScroll: number } | undefined;
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a, area');
      if (!link) return;
      link.setAttribute('data-astro-reload', '');
      if (
        !link.matches('.head-language a, .language-switcher a') ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return;
      event.preventDefault();
      const picker = link.closest<HTMLDetailsElement>('.head-language');
      const trigger = picker?.querySelector('summary');
      if (picker) picker.open = false;
      trigger?.focus({ preventScroll: true });
      switchLanguage(link.href, trigger ?? link);
    },
    true,
  );
  document.addEventListener(
    'submit',
    (event) => {
      (event.target as Element | null)?.closest('form')?.setAttribute('data-astro-reload', '');
    },
    true,
  );
  document.addEventListener('astro:before-swap', (event) => {
    const swap = event as SwapEvent;
    // Carry the active theme through the synchronous swap, including when
    // storage is blocked. Never expose a frame in the wrong color scheme.
    const theme = document.documentElement.dataset.theme;
    if (theme) swap.newDocument.documentElement.dataset.theme = theme;
    if (swap.info?.readingEdition && document.body.dataset.editionPage === swap.newDocument.body.dataset.editionPage) {
      restore = {
        position: captureReadingPosition(swap.sourceElement),
        focusId: swap.sourceElement?.id,
        drawer: document.body.classList.contains('drawer-open'),
        drawerScroll: document.querySelector('.drawer-inner')?.scrollTop ?? 0,
      };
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
      document
        .querySelectorAll('[data-drawer-toggle]')
        .forEach((toggle) => toggle.setAttribute('aria-expanded', 'true'));
      document
        .querySelectorAll('.shell, .site-footer, .brand, .site-head-tools')
        .forEach((node) => node.setAttribute('inert', ''));
      const inner = document.querySelector('.drawer-inner');
      if (inner) inner.scrollTop = state.drawerScroll;
      // Do not replay the menu's entrance animation during a language switch.
      document.querySelectorAll<HTMLElement>('.drawer, .drawer-toggle-float, .theme-toggle--float').forEach((node) => {
        node.style.animation = 'none';
      });
    }
    // All synchronous page enhancements (including audio and details) finish
    // before measuring the replacement text, still before the next paint.
    queueMicrotask(() => {
      restoreReadingPosition(state.position);
      if (state.focusId) document.getElementById(state.focusId)?.focus({ preventScroll: true });
    });
  });
  return (select: HTMLSelectElement) => switchLanguage(select.value, select);
}
