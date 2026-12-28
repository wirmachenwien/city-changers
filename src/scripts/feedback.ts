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
      const sources: { url: string; title: string; passage: boolean }[] = JSON.parse(embed.dataset.sources ?? '[]');
      const source = sources.find(entry => entry.url === params.get('page_url'));
      const url = feedbackUrl(embed.dataset.formUrl!, source?.url ?? chapterUrl, source?.title ?? embed.dataset.pageTitle ?? '');
      // HeyForm's standard embed reads its hidden fields from the iframe URL.
      const frameUrl = new URL(url);
      // Excerpts are reader-supplied context, never part of the canonical title.
      const excerpt = params.get('page_excerpt')?.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
      if (source?.passage && excerpt) frameUrl.searchParams.set('page_excerpt', [...excerpt].slice(0, 200).join(''));
      frameUrl.searchParams.set('type', 'standard');
      const frame = document.createElement('iframe');
      frame.title = embed.dataset.formTitle || 'Feedback';
      frame.src = frameUrl.href;
      embed.append(frame);
    };
    load();
  });
}
