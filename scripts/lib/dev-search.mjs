import { readFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST_DIR } from './paths.mjs';

const MIME_TYPES = {
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
};

function contentType(name) {
  const dot = name.lastIndexOf('.');
  return (dot !== -1 && MIME_TYPES[name.slice(dot).toLowerCase()]) || 'application/octet-stream';
}

/**
 * Serve prebuilt Pagefind index files directly from dist/pagefind/ in dev,
 * matching src/pages/downloads/[...file].ts so search can be built or
 * refreshed without restarting dev and dev startup does no site build.
 */
export function searchMiddleware(pagefindDir, base) {
  const root = resolve(pagefindDir);
  const prefix = `${base.replace(/\/$/, '')}/pagefind/`;
  return (req, res, next) => {
    const reqPath = (req.url ?? '').split('?')[0];
    if (!reqPath.startsWith(prefix)) return next();
    if (!['GET', 'HEAD'].includes(req.method ?? '')) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    let name;
    try {
      name = decodeURIComponent(reqPath.slice(prefix.length));
    } catch {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    const target = resolve(root, name);
    const rel = relative(root, target);
    if (!name || name.includes('\0') || !rel || rel.startsWith('..') || isAbsolute(rel)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    readFile(target).then(
      (content) => {
        res.setHeader('Content-Type', contentType(name));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', String(content.length));
        res.end(req.method === 'HEAD' ? undefined : content);
      },
      (error) => {
        if (error?.code === 'ENOENT' || error?.code === 'EISDIR' || error?.code === 'ENOTDIR') {
          res.statusCode = 404;
          res.end('Search index not built yet (run pnpm run build:search)');
          return;
        }
        next(error);
      },
    );
  };
}

/** @returns {import('astro').AstroIntegration} */
export default function devSearch() {
  let active = false;
  let base = '/';
  let pagefindDir = resolve(DIST_DIR, 'pagefind');
  return {
    name: 'dev-search',
    hooks: {
      'astro:config:setup': ({ command, config }) => {
        if (command !== 'dev') return;
        active = true;
        base = config.base;
        pagefindDir = join(fileURLToPath(config.root), DIST_DIR, 'pagefind');
      },
      'astro:server:setup': ({ server }) => {
        if (!active) return;
        server.middlewares.use(searchMiddleware(pagefindDir, base));
      },
    },
  };
}
