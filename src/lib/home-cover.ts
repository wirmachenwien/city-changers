/**
 * Extract the frontpage opening block (heading, intro text, and call-to-action
 * button) from rendered prose HTML so it sits inside the hero cover while the
 * remaining content stays in prose below.
 */
export function splitHomeIntro(html: string): { intro: string; rest: string } {
  const h1Index = html.search(/<h1\b/i);
  if (h1Index === -1) return { intro: '', rest: html };
  const buttonMatch = /<a\b[^>]*\bclass="[^"]*\bbutton-link\b[^"]*"[^>]*>[\s\S]*?<\/a>/i.exec(
    html.slice(h1Index),
  );
  if (!buttonMatch) return { intro: '', rest: html };
  const split = h1Index + buttonMatch.index + buttonMatch[0].length;
  const intro = html.slice(0, split).trim();
  if (/<(?:h2|aside)\b/i.test(intro)) return { intro: '', rest: html };
  return {
    intro,
    rest: html.slice(split).trimStart(),
  };
}
