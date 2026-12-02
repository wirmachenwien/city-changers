// Decode the requested photo before changing slides: never flash an empty
// frame. Adjacent preloading stays scoped to carousels near the viewport.
import { t } from '../lib/i18n';
import type { Language } from '../data/locales';

const imageLoads = new WeakMap<HTMLImageElement, Promise<void>>();

export function prepareSlide(slide: HTMLElement): Promise<void> {
  return Promise.all([...slide.querySelectorAll<HTMLImageElement>('img')].map(image => {
    const cached = imageLoads.get(image);
    if (cached) return cached;
    image.loading = 'eager';
    const ready = typeof image.decode === 'function' ? image.decode() : new Promise<void>((resolve, reject) => {
      if (image.complete) {
        if (image.naturalWidth > 0) resolve();
        else reject(new Error('Image unavailable'));
        return;
      }
      const cleanup = () => { image.removeEventListener('load', loaded); image.removeEventListener('error', failed); };
      const loaded = () => { cleanup(); resolve(); };
      const failed = () => { cleanup(); reject(new Error('Image unavailable')); };
      image.addEventListener('load', loaded);
      image.addEventListener('error', failed);
    });
    const pending = ready.catch(error => { imageLoads.delete(image); throw error; });
    imageLoads.set(image, pending);
    return pending;
  })).then(() => {});
}

export function initSlides(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-slides]')) {
    if (root.dataset.wired) continue;
    root.dataset.wired = 'true';
    const stage = root.querySelector<HTMLElement>('.slide-stage');
    const slides = [...root.querySelectorAll<HTMLElement>('.slide-stage > *')];
    if (!stage || slides.length === 0) continue;
    const counter = root.querySelector('[data-slide-count]');
    const status = root.querySelector('[data-slide-status]');
    const lang = document.documentElement.lang as Language;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let index = 0, requested = 0, request = 0;
    let finishTransition = () => {};
    const activate = (next: number) => {
      index = next;
      slides.forEach((slide, position) => {
        slide.classList.add('slide');
        slide.setAttribute('data-active', String(position === index));
        slide.setAttribute('aria-hidden', String(position !== index));
        slide.toggleAttribute('inert', position !== index);
      });
      if (counter) counter.textContent = `${index + 1} / ${slides.length}`;
    };
    const preloadNext = () => {
      if (slides.length > 1 && root.isConnected) void prepareSlide(slides[(index + 1) % slides.length]).catch(() => {});
    };
    const show = async (direction: number) => {
      requested = (requested + direction + slides.length) % slides.length;
      const next = requested, ticket = ++request;
      if (next === index) {
        root.removeAttribute('data-loading');
        stage.removeAttribute('aria-busy');
        if (status) status.textContent = '';
        return;
      }
      root.setAttribute('data-loading', '');
      stage.setAttribute('aria-busy', 'true');
      if (status) status.textContent = t(lang, 'slideshow.loading', 'Loading the next image.');
      try {
        await prepareSlide(slides[next]);
      } catch {
        if (ticket !== request || !root.isConnected) return;
        requested = index;
        root.removeAttribute('data-loading');
        stage.removeAttribute('aria-busy');
        if (status) status.textContent = t(lang, 'slideshow.failed', 'The image could not be loaded. Please try again.');
        return;
      }
      if (ticket !== request || !root.isConnected) return;
      root.removeAttribute('data-loading');
      stage.removeAttribute('aria-busy');
      if (status) status.textContent = '';
      finishTransition();
      const previous = slides[index];
      const oldHeight = stage.getBoundingClientRect().height;
      activate(next);
      const incoming = slides[index];
      if (!reduced.matches && typeof incoming.animate === 'function') {
        const newHeight = incoming.getBoundingClientRect().height;
        previous.setAttribute('data-leaving', '');
        root.setAttribute('data-transitioning', '');
        stage.style.height = `${oldHeight}px`;
        const timing = { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' as const };
        const animations = [
          incoming.animate([{ opacity: 0, transform: `translateX(${direction * 8}px)` }, { opacity: 1, transform: 'translateX(0)' }], timing),
          previous.animate([{ opacity: 1 }, { opacity: 0 }], timing),
          stage.animate([{ height: `${oldHeight}px` }, { height: `${newHeight}px` }], timing),
        ];
        const finish = () => {
          animations.forEach(animation => animation.cancel());
          previous.removeAttribute('data-leaving');
          stage.style.removeProperty('height');
          root.removeAttribute('data-transitioning');
          if (finishTransition === finish) finishTransition = () => {};
        };
        finishTransition = finish;
        void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
          if (finishTransition === finish) finish();
        });
      }
      preloadNext();
    };
    root.querySelector('[data-slide-prev]')?.addEventListener('click', () => void show(-1));
    root.querySelector('[data-slide-next]')?.addEventListener('click', () => void show(1));
    activate(0);
    const visible = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { preloadNext(); visible?.disconnect(); }
    }, { rootMargin: '300px' }) : undefined;
    if (visible) visible.observe(root);
    else preloadNext();
    const onReducedMotion = () => { if (reduced.matches) finishTransition(); };
    reduced.addEventListener('change', onReducedMotion);
    document.addEventListener('astro:before-swap', () => {
      request++;
      finishTransition();
      visible?.disconnect();
      reduced.removeEventListener('change', onReducedMotion);
    }, { once: true });
  }
}
