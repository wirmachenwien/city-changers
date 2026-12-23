import { feedbackUrl } from '../lib/feedback.ts';

export function initFeedback(): void {
  document.querySelectorAll<HTMLElement>('[data-feedback]').forEach((container) => {
    if (container.dataset.feedbackReady) return;
    container.dataset.feedbackReady = 'true';
    const embed = container.querySelector<HTMLElement>('[data-feedback-embed]');
    if (!embed?.dataset.formUrl) return;

    const load = () => {
      if (embed.querySelector('iframe')) return;
      const pageUrl = embed.dataset.pageUrl || `${window.location.origin}${window.location.pathname}`;
      const url = feedbackUrl(embed.dataset.formUrl!, pageUrl, embed.dataset.pageTitle || '');
      // HeyForm's standard embed is an iframe with settings and hidden fields
      // in its query string. Creating it directly avoids the vendor script's
      // global form-ID deduplication breaking Astro reading-edition swaps.
      const frameUrl = new URL(url);
      frameUrl.searchParams.set('type', 'standard');
      const frame = document.createElement('iframe');
      frame.title = embed.dataset.formTitle || 'Feedback';
      frame.src = frameUrl.href;
      embed.append(frame);
    };
    load();
  });
}
