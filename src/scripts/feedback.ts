import { feedbackUrl } from '../lib/feedback.ts';

type Source = { url: string; title: string; chapter?: string };
type Excerpt = (element: HTMLElement) => string;

// The published chapter doubles as its passage index. Parse it in an inert
// template; never mount the chapter, run its scripts or use text from the URL.
async function publishedExcerpt(source: Source, id: string, excerptFor: Excerpt): Promise<string> {
  try {
    const response = await fetch(new URL(source.url).pathname, {
      mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return '';
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const target = template.content.querySelector<HTMLElement>(`main [data-prose] [data-passage="${id}"]`);
    if (!target) return '';
    const text = excerptFor(target).replace(/[\p{Cc}\s]+/gu, ' ').trim();
    return [...text].slice(0, 200).join('');
  } catch {
    // Offline, stale links and timeouts still allow chapter-level feedback.
    return '';
  }
}

export async function initFeedback(excerptFor: Excerpt): Promise<void> {
  const embed = document.querySelector<HTMLElement>('[data-feedback-embed]');
  const container = embed?.closest<HTMLElement>('[data-feedback]');
  if (!container || !embed?.dataset.formUrl || container.dataset.feedbackReady) return;
  container.dataset.feedbackReady = 'true';
  const params = new URL(window.location.href).searchParams;
  const sources: Source[] = JSON.parse(embed.dataset.sources ?? '[]');
  // This is the subject of the feedback, not proof of the reader's history.
  const source = sources.find(entry => params.has('chapter')
    ? entry.chapter === params.get('chapter')
    : entry.url === params.get('page_url'));
  const page = source?.url ?? embed.dataset.pageUrl ?? `${window.location.origin}${window.location.pathname}`;
  const title = source?.title ?? embed.dataset.pageTitle ?? '';
  const url = new URL(feedbackUrl(embed.dataset.formUrl, page, title));
  const direct = container.querySelector<HTMLAnchorElement>('[data-feedback-direct]');
  if (direct) direct.href = url.href;

  const id = params.get('passage') ?? '';
  const excerpt = source?.chapter && /^[a-f0-9]{16}$/.test(id)
    ? await publishedExcerpt(source, id, excerptFor) : '';
  if (excerpt) url.searchParams.set('page_excerpt', excerpt);
  const context = container.querySelector<HTMLElement>('[data-feedback-context]');
  if (source && context) {
    context.querySelector<HTMLElement>('[data-feedback-title]')!.textContent = title;
    const quote = context.querySelector<HTMLElement>('[data-feedback-quote]')!;
    quote.textContent = excerpt ? (document.documentElement.lang === 'en' ? `“${excerpt}”` : `„${excerpt}“`) : '';
    quote.hidden = !excerpt;
    context.hidden = false;
  }
  if (direct) direct.href = url.href;
  url.searchParams.set('type', 'standard');
  const frame = document.createElement('iframe');
  frame.title = embed.dataset.formTitle || 'Feedback';
  frame.referrerPolicy = 'no-referrer';
  frame.src = url.href;
  embed.append(frame);
}
