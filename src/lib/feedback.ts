import type { Language } from '../data/locales';

interface FeedbackForm {
  url: string;
  label: string;
  context: string;
  reset: string;
  direct: string;
}

// Opt in each edition separately: never fall back to another language's form.
export const feedbackForms: Partial<Record<Language, FeedbackForm>> = {
  de: {
    url: 'https://forms.wirmachen.wien/form/8HLD4Ai1',
    label: 'Feedback geben',
    context: 'Dein Feedback bezieht sich auf:',
    reset: 'Bezug entfernen und Formular neu laden',
    direct: 'Formular direkt öffnen',
  },
  'de-x-einfach': {
    // Both German editions share the test form until a separate one is ready.
    url: 'https://forms.wirmachen.wien/form/8HLD4Ai1',
    label: 'Feedback geben',
    context: 'Deine Rückmeldung ist zu:',
    reset: 'Ohne diesen Bezug neu starten',
    direct: 'Formular in einem neuen Fenster öffnen',
  },
  en: {
    url: 'https://forms.wirmachen.wien/form/QzLGxpQc',
    label: 'Give feedback',
    context: 'Your feedback is about:',
    reset: 'Remove this reference and reload the form',
    direct: 'Open the form in a new window',
  },
  sl: {
    url: 'https://forms.wirmachen.wien/form/DJsf1Jg6',
    label: 'Pošlji povratne informacije',
    context: 'Tvoje mnenje se nanaša na:',
    reset: 'Odstrani sklic in znova naloži obrazec',
    direct: 'Odpri obrazec v novem oknu',
  },
};

export function feedbackParams(pageUrl: string, pageTitle: string) {
  return new URLSearchParams({ page_url: pageUrl, page_title: pageTitle, source: 'toolbox' });
}

export function feedbackUrl(formUrl: string, pageUrl: string, pageTitle: string): string {
  const url = new URL(formUrl);
  feedbackParams(pageUrl, pageTitle).forEach((value, key) => url.searchParams.set(key, value));
  return url.href;
}
