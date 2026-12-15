// Keep edition IDs in tracks/URLs while sending a supported language to TTS.
export const narrationLanguage = edition => edition === 'de-x-einfach' ? 'de' : edition;
export const audioLanguageTag = edition => ({ en: 'eng', de: 'deu', sl: 'slv' })[narrationLanguage(edition)];
