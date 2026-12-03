// Pure file-size formatting helper (plain erasable TypeScript so Node can
// import it directly in tests alongside Astro components).

export function formatDownloadSize(bytes: number, lang: string = 'en'): string {
  if (bytes < 1048576) {
    return `${Math.ceil(bytes / 1024)} KB`;
  }
  const locale = lang === 'de-x-einfach' ? 'de' : lang;
  const mb = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(bytes / 1048576);
  return `${mb} MB`;
}
