// Keeps anchored scrolling (footnotes, backlinks, heading
// permalinks, bookmark targets) clear of the sticky masthead. The header
// wraps to multiple rows on narrow screens, so its height is measured at
// runtime and exposed as --scroll-offset, which the global
// scroll-padding-block-start consumes.
export function initScrollOffset(): void {
  const header = document.querySelector<HTMLElement>('.site-head');
  if (!header) return;
  // Non-nullable alias: narrowing of the query result above is not
  // preserved inside the nested closures below.
  const headerEl: HTMLElement = header;
  const root = document.documentElement;
  const EXTRA = 16;

  function update(): void {
    if (!headerEl.isConnected) return;
    const height = Math.ceil(headerEl.getBoundingClientRect().height);
    root.style.setProperty('--scroll-offset', `${height + EXTRA}px`);
    // Exact height for the modeless nav drawer, whose full-height sheet
    // covers the sticky masthead (only the toggle floats above it).
    root.style.setProperty('--site-head-height', `${height}px`);
    // Match the open drawer's top controls (language, theme, close) to the
    // vertically centered mobile hamburger inside the masthead.
    const menuToggle = headerEl.querySelector<HTMLElement>('.menu-toggle');
    if (menuToggle && menuToggle.offsetHeight > 0) {
      const headerTop = headerEl.getBoundingClientRect().top;
      const toggleTop = menuToggle.getBoundingClientRect().top;
      root.style.setProperty('--drawer-controls-top', `${Math.round(toggleTop - headerTop)}px`);
    } else {
      root.style.removeProperty('--drawer-controls-top');
    }
  }

  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('load', update);
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(update);
    observer.observe(headerEl);
    document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true });
  }
  document.addEventListener('astro:before-swap', () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    window.removeEventListener('load', update);
  }, { once: true });
  if (document.fonts?.ready) {
    void document.fonts.ready.then(update);
  }
}
