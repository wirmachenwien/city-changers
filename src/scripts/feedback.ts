import { feedbackUrl } from '../lib/feedback.ts';

export function initFeedback(): void {
  document.querySelectorAll<HTMLElement>('[data-feedback]').forEach((container) => {
    if (container.dataset.feedbackReady) return;
    container.dataset.feedbackReady = 'true';
    const embed = container.querySelector<HTMLElement>('[data-feedback-embed]');
    if (!embed?.dataset.formUrl) return;

    const load = () => {
      if (embed.querySelector('iframe')) return;
      const chapterUrl = embed.dataset.pageUrl || `${window.location.origin}${window.location.pathname}`;
      const params = new URL(window.location.href).searchParams;
      const source = params.get('page_url') ?? '';
      const fromToolbox = source.startsWith(`${new URL(chapterUrl).origin}/`);
      const pageUrl = fromToolbox ? source : chapterUrl;
      const title = (fromToolbox && params.get('page_title')) || embed.dataset.pageTitle || '';
      const url = feedbackUrl(embed.dataset.formUrl!, pageUrl, title);
      // HeyForm's standard embed reads its hidden fields from the iframe URL.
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
