// Share the glossary list's raw-term slug scheme, including duplicate slugs.
import { glossaryTerms, normalizeGlossaryForm } from '../data/glossary.ts';
import type { Language } from '../data/locales';
import { slugifyTerms } from './slug.ts';
import { bookUrl } from './site.ts';

export function glossaryTermUrl(lang: Language, surface: string): string | undefined {
  const entries = glossaryTerms[lang];
  const normalized = normalizeGlossaryForm(surface);
  const index = entries.findIndex(entry => [entry.term, ...entry.forms]
    .some(form => normalizeGlossaryForm(form) === normalized));
  if (index < 0) return undefined;
  const slug = slugifyTerms(entries.map(entry => entry.term))[index];
  return `${bookUrl(lang, 'glossary')}#${slug}`;
}
