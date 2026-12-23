import type { Language } from '../data/locales';

interface FeedbackForm {
  url: string;
  label: string;
}

// Opt in each edition separately: never fall back to another language's form.
export const feedbackForms: Partial<Record<Language, FeedbackForm>> = {
  de: {
    url: 'https://forms.wirmachen.wien/form/8HLD4Ai1',
    label: 'Feedback geben',
  },
  'de-x-einfach': {
    // Both German editions share the test form until a separate one is ready.
    url: 'https://forms.wirmachen.wien/form/8HLD4Ai1',
    label: 'Feedback geben',
  },
};

export function feedbackUrl(formUrl: string, pageUrl: string, pageTitle: string): string {
  const url = new URL(formUrl);
  url.searchParams.set('page_url', pageUrl);
  url.searchParams.set('page_title', pageTitle);
  url.searchParams.set('source', 'toolbox');
  return url.href;
}
