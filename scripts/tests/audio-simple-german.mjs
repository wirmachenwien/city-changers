import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { makePlan } from '../audio/plan.mjs';
import { narrationKey, retainedNarrationKey } from '../audio/narration-key.mjs';
import { narrationLanguage, audioLanguageTag } from '../audio/language.mjs';
import { audiobookFilename } from '../audio/media.mjs';
import { artifactPattern } from '../audio/release.mjs';
import { hash, parseSource } from '../audio/content.mjs';
import remarkAudioBlocks from '../../src/lib/remark-audio-blocks.mjs';

test('simple German keeps its edition identity but uses German speech and metadata', () => {
  const plan = makePlan();
  const chapters = plan.chapters.filter(c => c.lang === 'de-x-einfach');
  assert.equal(chapters.length, 7);
  assert.equal(chapters.reduce((sum, c) => sum + c.characters, 0), 49834);
  assert.equal(narrationLanguage('de-x-einfach'), 'de');
  assert.equal(audioLanguageTag('de-x-einfach'), 'deu');
  assert.ok(chapters.every(c => c.pageUrl.includes('/de-x-einfach/')));
  assert.ok(chapters.flatMap(c => c.units).every(u => !u.text.includes('undefined')));
  const glossary = JSON.parse(readFileSync('src/data/glossary.json', 'utf8'));
  const entries = chapters.find(c => c.file === 'glossary').blocks.filter(b => b.kind === 'glossary');
  assert.deepEqual(entries.map(b => b.term), glossary['de-x-einfach'].map(e => e.term));
  assert.notDeepEqual(entries.map(b => b.text), plan.chapters.find(c => c.id === 'de/glossary').blocks.filter(b => b.kind === 'glossary').map(b => b.text));
  const filename = audiobookFilename('Toolbox', 'de-x-einfach');
  assert.equal(filename, 'toolbox-de-x-einfach.m4b');
  assert.ok(artifactPattern.test(`${'a'.repeat(20)}/de-x-einfach/${filename}`));
  assert.ok(!artifactPattern.test(`${'a'.repeat(20)}/de-x-einfach/../${filename}`));
});

test('identical German speech reuses retained audio across editions with the same voice', () => {
  const config = JSON.parse(readFileSync('audio/config.json', 'utf8'));
  const text = 'Ein gemeinsamer Satz.';
  const key = narrationKey(config, text, 'de');
  assert.equal(narrationKey(config, text, 'de-x-einfach'), key);
  const changed = structuredClone(config);
  changed.voiceHashes['de-x-einfach'] = hash('different-voice');
  assert.notEqual(narrationKey(changed, text, 'de-x-einfach'), key);
  const fixture = structuredClone(config);
  fixture.voiceHashes['de-x-einfach'] = hash('fixture-voice');
  const record = { config: fixture, unit: { lang: 'de-x-einfach', text, cacheKey: narrationKey(fixture, text, 'de-x-einfach') },
    request: { language_code: 'de', inputs: [{ voice_id: 'fixture-voice' }] } };
  assert.equal(retainedNarrationKey(record), record.unit.cacheKey);
});

test('simple-German MDX receives audio hooks just like the standard editions', () => {
  const tree = parseSource('---\ntitle: Test\n---\n# 1. Ein Titel\n\nEin einfacher Satz.', 'de-x-einfach', {}).tree;
  remarkAudioBlocks()(tree, { path: `${process.cwd()}/src/content/book/de-x-einfach/01.mdx` });
  assert.ok(tree.children.filter(node => ['heading', 'paragraph'].includes(node.type))
    .every(node => node.data?.hProperties?.['data-audio-block']));
});

test('generation language selector rejects ambiguous or empty selections before requests', () => {
  for (const args of [
    ['--language', 'de-x-einfach', '--chapter', 'de/01'],
    ['--language', 'de-x-einfach', '--units', 'de/01/test/0'],
    ['--language', 'not-an-edition'],
  ]) {
    const result = spawnSync(process.execPath, ['scripts/audio/cli.mjs', 'generate', '--budget', '47977', ...args],
      { encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /either|Unknown or empty language/);
  }
});

test('mocked generation sends German language code, selects only the edition and reuses German recordings', () => {
  const root = mkdtempSync(join(tmpdir(), 'simple-german-audio-'));
  const write = (file, value) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), typeof value === 'string' ? value : JSON.stringify(value));
  };
  const config = JSON.parse(readFileSync('audio/config.json', 'utf8'));
  config.voices = { de: 'ELEVENLABS_VOICE_ID', 'de-x-einfach': 'ELEVENLABS_VOICE_ID' };
  config.voiceHashes = { de: hash('fixture-voice'), 'de-x-einfach': hash('fixture-voice') };
  write('audio/config.json', config);
  write('audio/blocks.json', { chapters: {} });
  write('audio/overrides.json', { bindings: {}, blocks: {} });
  write('src/data/glossary.json', {});
  write('src/data/works.json', { de: { chapters: [{ file: '01' }] }, 'de-x-einfach': { chapters: [{ file: '01' }] } });
  const shared = 'Ein gemeinsamer Satz.';
  const added = 'Ein einfacher Satz.';
  write('src/content/book/de/01.mdx', `---\ntitle: Test\n---\n${shared}`);
  write('src/content/book/de-x-einfach/01.mdx', `---\ntitle: Test\n---\n${shared}\n\n${added}`);
  const cli = new URL('../audio/cli.mjs', import.meta.url).href;
  const script = `
    import assert from 'node:assert/strict';
    let posts=0;
    globalThis.fetch=async (url,options={})=>{
      let data;
      if(options.method==='POST'){
        posts++;
        const request=JSON.parse(options.body);
        assert.equal(request.language_code,'de');
        const text=request.inputs[0].text;
        assert.equal(text,process.env.EXPECTED_TEXT);
        data={audio_base64:Buffer.from('fixture').toString('base64'),alignment:{characters:[...text],
          character_start_times_seconds:[...text].map((_,i)=>i*.01),character_end_times_seconds:[...text].map((_,i)=>(i+1)*.01)}};
      }else if(url.endsWith('/v1/models'))data=[{model_id:'eleven_v4',can_do_text_to_speech:true,languages:[{language_id:'de'}]}];
      else if(url.endsWith('/v1/user/subscription'))data={character_limit:1000,character_count:0};
      else if(url.endsWith('/v1/voices/fixture-voice'))data={};
      else throw Error('Unexpected mocked route');
      return {ok:true,headers:new Headers(),json:async()=>data};
    };
    process.argv=['node','cli','generate','--language',process.env.EDITION,'--budget',process.env.BUDGET,'--yes'];
    await import(${JSON.stringify(cli)});
    console.log('POSTS='+posts);
  `;
  const run = (edition, text, budget = text.length) => spawnSync(process.execPath, ['--input-type=module', '-e', script],
    { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, EDITION: edition, EXPECTED_TEXT: text, BUDGET: String(budget),
      ELEVENLABS_API_KEY: 'fixture-key', ELEVENLABS_VOICE_ID: 'fixture-voice' } });
  const original = run('de', shared);
  assert.equal(original.status, 0, original.stderr);
  const overBudget = run('de-x-einfach', added, added.length - 1);
  assert.notEqual(overBudget.status, 0);
  assert.match(overBudget.stdout, /POSTS=0/);
  const simple = run('de-x-einfach', added);
  assert.equal(simple.status, 0, simple.stderr);
  assert.match(simple.stdout, /POSTS=1/);
  assert.match(simple.stdout, /cached units reused/);
  const resumed = run('de-x-einfach', added);
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.match(resumed.stdout, /POSTS=0/);
});
