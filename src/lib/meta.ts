// Document-head metadata helpers: title formatting, Open Graph locales,
// and plain-text description excerpts from MDX chapter bodies.
import type { Language } from '../data/locales';

const OG_LOCALE: Record<Language, string> = {
  en: 'en_GB',
  de: 'de_AT',
  'de-x-einfach': 'de_AT',
  sl: 'sl_SI',
};

/** Open Graph `language_TERRITORY` locale code for a handbook language. */
export function ogLocale(lang: Language): string {
  return OG_LOCALE[lang] ?? lang;
}

/** Unique alternate `og:locale` values for the other configured languages. */
export function ogAlternateLocales(lang: Language, allLangs: readonly Language[]): string[] {
  const current = ogLocale(lang);
  return [...new Set(allLangs.map(ogLocale))].filter((locale) => locale !== current);
}

/**
 * Format `<title>` and `og:title`, avoiding `<Name> – <Name>` duplication when
 * a page's own title matches the project name (e.g. frontpages).
 */
export function formatPageTitles(
  title: string,
  projectName: string,
  divider: string,
): { fullTitle: string; ogTitle: string } {
  if (title === projectName) {
    return { fullTitle: projectName, ogTitle: projectName };
  }
  return {
    fullTitle: `${title}${divider}${projectName}`,
    ogTitle: title,
  };
}

/**
 * Extract a plain-text meta description from the first prose paragraph of an
 * MDX body, stripping markdown/JSX syntax and truncating cleanly.
 */
export function extractMetaDescription(mdxBody: string | undefined, maxLen = 160): string {
  if (!mdxBody) return '';
  const body = mdxBody
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  for (const rawBlock of body.split(/\r?\n\s*\r?\n/)) {
    const block = rawBlock.trim();
    if (!block) continue;
    // Skip headings, quotes, lists, block MDX components, HTML comments, and imports/exports.
    if (/^(?:#{1,6}\s|>|\s*[-*+]\s|\s*\d+\.\s|<[A-Z!]|import\s|export\s)/.test(block)) continue;

    const plain = block
      .replace(/<Footnote\b[^>]*\/>/g, '')
      .replace(/<\/?[A-Za-z][^>]*>/g, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/(\*\*|__|\*|_)(.*?)\1/g, '$2')
      .replace(/\s+/g, ' ')
      .trim();
    if (!plain) continue;
    if (plain.length <= maxLen) return plain;

    const cut = plain.slice(0, maxLen);
    const lastSentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (lastSentence >= 80) return cut.slice(0, lastSentence + 1).trim();

    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-–—]+$/, '').trim()}…`;
  }
  return '';
}
