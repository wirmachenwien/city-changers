import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePlan, read, path } from './plan.mjs';
import { hash } from './content.mjs';
import { validateReleaseInventory } from './release.mjs';
import { validateSentenceCues } from './sentence-cues.mjs';
import { validateCues } from './media.mjs';
import { audiobookMetadataHash } from './audiobook-metadata.mjs';
import { outputProcessingValid, audiobookSequenceMatches } from './output-identity.mjs';
import { audioFreshnessSummary } from './freshness-report.mjs';

export function inspectAudioRelease({ allowMissing = false } = {}) {
  const plan = makePlan();
  if (!existsSync(path('audio/release.json'))) {
    if (allowMissing && !existsSync(path('audio/published.json'))) return { release: null, freshness: audioFreshness(plan, null) };
    throw new Error('Missing audio/release.json; run pnpm run audio:prepare');
  }
  const inventory = read('audio/release.json');
  // Verify the published edition against itself, not today's desired inputs.
  const release = validateReleaseInventory(inventory, inventory.edition);
  const publication = read('audio/published.json');
  if (JSON.stringify(publication) !== JSON.stringify(release.publication)) throw new Error('Audio publication and release inventory differ');
  if (new Set(publication.chapters.map(c => c.id)).size !== publication.chapters.length ||
      new Set(publication.audiobooks.map(b => b.lang)).size !== publication.audiobooks.length) throw new Error('Duplicate audio catalogue entries');
  for (const track of publication.chapters) {
    const chapter = plan.chapters.find(c => c.id === track.id);
    if (track.cueSchemaVersion !== 2 || !Number.isFinite(track.duration) || track.duration <= 0 || !Array.isArray(track.blockIds)) throw new Error(`${track.id}: invalid audio release`);
    for (const item of [track.cues]) {
      const data = readFileSync(path(`public/audio/${item.file}`));
      if (data.length !== item.bytes || hash(data) !== item.sha256 || item.url !== `/audio/${item.file}`) throw new Error(`${track.id}: invalid website artifact ${item.file}`);
    }
    const cues = read(`public/audio/${track.cues.file}`);
    if (cues.schemaVersion !== 2 || cues.granularity !== 'sentence' || cues.revision !== track.revision || cues.chapterId !== track.id) throw new Error(`${track.id}: cue revision mismatch`);
    validateCues(cues.cues, track.duration, track.blockIds);
    validateCues(cues.sentenceCues, track.duration, track.blockIds);
    if (chapter && track.scriptHash === chapter.scriptHash) validateSentenceCues(cues.sentenceCues, track.duration, chapter.blocks, chapter.lang);
  }
  for (const book of publication.audiobooks) {
    const expected = publication.chapters.filter(c => c.lang === book.lang);
    if (book.metadataVersion !== 2 || !audiobookSequenceMatches(book, expected) ||
        !Number.isFinite(book.duration) || book.duration <= 0) throw new Error(`${book.lang}: invalid audiobook`);
  }
  return { release, freshness: audioFreshness(plan, publication, release.edition) };
}

export function audioFreshness(plan, publication, edition) {
  const chapters = plan.chapters.filter(chapter => {
    const track = publication?.chapters.find(c => c.id === chapter.id);
    return !track || track.sourceHash !== chapter.sourceHash || track.scriptHash !== chapter.scriptHash ||
      track.assemblyHash !== chapter.assemblyHash || track.pageUrl !== chapter.pageUrl || !outputProcessingValid(track, plan.config.processing);
  }).map(c => ({ id: c.id, title: c.title, lang: c.lang }));
  const languages = [...new Set(plan.chapters.map(c => c.lang))];
  const audiobooks = languages.filter(lang => {
    const book = publication?.audiobooks.find(b => b.lang === lang);
    const expected = plan.chapters.filter(c => c.lang === lang).map(c => publication?.chapters.find(p => p.id === c.id));
    return chapters.some(c => c.lang === lang) || !book || book.metadataHash !== audiobookMetadataHash(plan, lang) ||
      !outputProcessingValid(book, plan.config.processing) || !audiobookSequenceMatches(book, expected);
  });
  const configurationChanged = !publication || publication.planHash !== plan.planHash ||
    JSON.stringify(edition) !== JSON.stringify(read('audio/edition.json')) ||
    publication.chapters.length !== plan.chapters.length || publication.audiobooks.length !== languages.length;
  return { stale: configurationChanged || chapters.length > 0 || audiobooks.length > 0, configurationChanged, chapters, audiobooks };
}

export function checkAudioRelease({ allowStale = false, ...options } = {}) {
  const result = inspectAudioRelease(options);
  if (!allowStale && result.release && result.freshness.stale) throw new Error('Audio release configuration/content changed or stale/incomplete audio release; run pnpm run audio:prepare');
  return result.release;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { release, freshness } = inspectAudioRelease({ allowMissing: process.argv.includes('--allow-missing') });
    if (freshness.stale && release && !process.argv.includes('--allow-stale')) throw new Error('Audio release configuration/content changed or stale/incomplete audio release; run pnpm run audio:prepare');
    if (process.argv.includes('--report')) {
      const summary = audioFreshnessSummary(freshness);
      console.log(summary);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `status=${JSON.stringify(freshness)}\n`);
      if (freshness.stale && process.env.GITHUB_ACTIONS) console.log('::warning title=Audio update needed::Audio is missing or outdated. Deployment is allowed; see the audio summary for affected chapters and languages.');
    }
    console.log(release ? `Audio release candidate valid: ${release.tag}` : 'No audio edition configured; no audio publication required.');
  } catch (error) { console.error(`Audio: ${error.message}`); process.exitCode = 1; }
}
