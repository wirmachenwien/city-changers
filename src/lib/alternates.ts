// Same-page URLs in every language (for the language switcher + hreflang).
// Lives apart from lib/site.ts because book chapters resolve their
// per-language URL slug from the MDX frontmatter title via the content
// collection — server-only, while lib/site.ts stays client-safe.
import { languages } from '../../handbook.config.ts';
import type { Language } from '../../handbook.config.ts';
import { bookToc } from '../data/book-toc';
import { getWork } from '../data/works';
import { bookUrl, pageUrl } from './site';

export function availableLanguages(kind: 'page' | 'book', file: string) {
  if (kind === 'page' || file === 'index') return languages;
  return languages.filter(lang => getWork(lang).chapters.some(chapter => chapter.web && chapter.file === file));
}

// Pickers always offer every language. Only actual translations belong in the head.
export async function languageTargets(kind: 'page' | 'book', file: string) {
  const translations = await alternates(kind, file);
  return languages.map(lang =>
    translations.find(target => target.lang === lang) ?? { lang, url: pageUrl(lang, 'index') }
  );
}

export async function alternates(
  kind: 'page' | 'book',
  file: string,
): Promise<{ lang: Language; url: string }[]> {
  if (kind === 'page') {
    return languages.map((lang) => ({ lang, url: pageUrl(lang, file) }));
  }
  return Promise.all(
    availableLanguages(kind, file).map(async (lang) => {
      const entry = (await bookToc(lang)).find((chapter) => chapter.file === file);
      return { lang, url: entry?.url ?? bookUrl(lang, file) };
    }),
  );
}
