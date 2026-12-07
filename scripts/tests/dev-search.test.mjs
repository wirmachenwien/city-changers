import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import devSearch, { searchMiddleware } from '../lib/dev-search.mjs';

test('search integration only activates middleware in dev and runs no startup build', async () => {
  for (const command of ['build', 'preview', 'sync']) {
    const plugin = devSearch();
    let mounted = false;
    await plugin.hooks['astro:config:setup']({ command, config: { base: '/', root: import.meta.url } });
    plugin.hooks['astro:server:setup']({ server: { middlewares: { use: () => { mounted = true; } } } });
    assert.equal(mounted, false, command);
  }
  const devPlugin = devSearch();
  let devMounted = false;
  await devPlugin.hooks['astro:config:setup']({ command: 'dev', config: { base: '/', root: import.meta.url } });
  devPlugin.hooks['astro:server:setup']({ server: { middlewares: { use: () => { devMounted = true; } } } });
  assert.equal(devMounted, true);
});

test('dev search serves prebuilt assets from disk under the base path with correct MIME and no caching', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dev-search-'));
  const files = [
    { path: 'pagefind.js', content: Buffer.from('export const search = () => {};') },
    { path: 'pagefind-entry.json', content: Buffer.from('{"languages":{}}') },
    { path: 'pagefind-ui.css', content: Buffer.from('body {}') },
    { path: 'wasm.en.pagefind', content: Buffer.from([0, 1, 2]) },
    { path: 'fragment/en_test.pf_fragment', content: Buffer.from([3, 4]) },
  ];
  try {
    for (const base of ['/', '/handbook/']) {
      const middleware = searchMiddleware(dir, base);
      const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 418; res.end(); }));
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const origin = `http://127.0.0.1:${server.address().port}`;
      const prefix = `${origin}${base}pagefind/`;
      try {
        const unbuilt = await fetch(`${prefix}pagefind.js`);
        assert.equal(unbuilt.status, 404);
        assert.match(await unbuilt.text(), /pnpm run build:search/);

        for (const file of files) {
          const target = join(dir, file.path);
          mkdirSync(join(target, '..'), { recursive: true });
          writeFileSync(target, file.content);
        }

        for (const file of files) {
          const response = await fetch(`${prefix}${file.path}?v=1`);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.content);
          if (file.path.endsWith('.js')) assert.equal(response.headers.get('content-type'), 'text/javascript');
          if (file.path.endsWith('.json')) assert.equal(response.headers.get('content-type'), 'application/json');
          if (file.path.endsWith('.css')) assert.equal(response.headers.get('content-type'), 'text/css');
          if (file.path.endsWith('.pagefind')) assert.equal(response.headers.get('content-type'), 'application/octet-stream');
        }
        const head = await fetch(`${prefix}pagefind.js`, { method: 'HEAD' });
        assert.equal(head.status, 200);
        assert.equal(await head.text(), '');
        assert.equal((await fetch(`${prefix}missing.js`)).status, 404);
        assert.equal((await fetch(`${prefix}%2e%2e%2fsite/index.html`)).status, 404);
        assert.equal((await fetch(`${prefix}pagefind.js`, { method: 'POST' })).status, 404);
        assert.equal((await fetch(`${origin}${base}search.html`)).status, 418);
      } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(dir, { recursive: true });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
