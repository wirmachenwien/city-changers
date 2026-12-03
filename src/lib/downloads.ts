import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { settings } from '../data/settings';
import { downloadCacheRoot } from '../../scripts/lib/downloads-cache.mjs';

type DownloadFormat = 'pdf' | 'epub';

let cachedManifest: Record<string, { size?: number }> | null | undefined;

function readDownloadManifest(): Record<string, { size?: number }> | null {
  if (cachedManifest !== undefined) return cachedManifest;
  let manifest: Record<string, { size?: number }> | null = null;
  try {
    const manifestPath = path.join(process.cwd(), downloadCacheRoot(), 'manifest.json');
    if (existsSync(manifestPath)) {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    }
  } catch {
    manifest = null;
  }
  cachedManifest = manifest;
  return manifest;
}

export function downloadFormat(href: string): DownloadFormat | null {
  const clean = href.split(/[?#]/)[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.pdf')) return 'pdf';
  if (clean.endsWith('.epub')) return 'epub';
  return null;
}

export function downloadEnabled(href: string): boolean {
  const format = downloadFormat(href);
  return format ? settings.downloads[format] : true;
}

export function downloadBytes(href: string): number | null {
  const clean = href.split(/[?#]/)[0] ?? '';
  const file = path.basename(clean);
  if (!file) return null;
  const distPath = path.join(process.cwd(), 'dist', 'downloads', file);
  if (existsSync(distPath)) {
    const stat = statSync(distPath);
    if (stat.isFile() && Number.isFinite(stat.size)) return stat.size;
  }
  const size = readDownloadManifest()?.[`downloads/${file}`]?.size;
  return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : null;
}
