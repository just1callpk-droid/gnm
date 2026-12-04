/**
 * Copies images used by captured content pages (data/content-import.json) from the old store's
 * hosts into R2 and rewrites the page bodies to the R2 URLs. Images that no longer exist at the
 * source are removed from the pages (with their caption). Third-party stock images are left as is.
 * Resumable: progress is checkpointed to data/content-media-migration.json.
 * Usage: pnpm content:media   (then pnpm content:load -- --refresh)
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createR2PresignedUpload, type R2UploadConfiguration } from '@gnm/integrations';

const env = process.env;
const orgId = env.STOREFRONT_ORG_ID;
const required = ['STOREFRONT_ORG_ID', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'];
const missing = required.filter((name) => !env[name]);
if (missing.length || !orgId) throw new Error(`Missing env: ${missing.join(', ')}`);
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

const r2: R2UploadConfiguration = {
  accountId: env.R2_ACCOUNT_ID!,
  accessKeyId: env.R2_ACCESS_KEY_ID!,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
  bucket: env.R2_BUCKET!,
  publicBaseUrl: env.R2_PUBLIC_BASE_URL!,
};
const dataDir = resolve(import.meta.dirname, '../../../data');
const importPath = resolve(dataDir, 'content-import.json');
const checkpointPath = resolve(dataDir, 'content-media-migration.json');
const CONCURRENCY = 16;
const MAX_BYTES = 15 * 1024 * 1024;
const OWN_HOSTS = new Set(['static-assets-prod.fnp.ae', 'static-assets-prod.fnp.qa', 'www.fnp.ae', 'blog.fnp.ae', 'i1.fnp.sg']);
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/svg+xml': 'svg',
};

interface Page { slug: string; body: string }
type Outcome = { publicUrl: string } | { gone: true };
const done: Record<string, Outcome> = await readFile(checkpointPath, 'utf8')
  .then((text) => JSON.parse(text) as Record<string, Outcome>)
  .catch(() => ({}));

/** Where to download a captured URL from; null when it is not one of the old store's hosts. */
function sourceFor(url: string): string | null {
  // A few captured pages kept site-relative product shots as https://images/...
  if (url.startsWith('https://images/')) return `https://www.fnp.ae/images/${url.slice('https://images/'.length)}`;
  try {
    const parsed = new URL(url);
    return OWN_HOSTS.has(parsed.hostname) ? `https://${parsed.hostname}${parsed.pathname}${parsed.search}` : null;
  } catch {
    return null;
  }
}

async function copy(url: string, source: string): Promise<Outcome> {
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000), headers: { accept: 'image/*' } });
  if (response.status === 404 || response.status === 410 || response.status === 403) return { gone: true };
  if (!response.ok) throw new Error(`DOWNLOAD_${response.status}`);
  const contentType = (response.headers.get('content-type') ?? '').split(';')[0]!.trim();
  const extension = EXTENSIONS[contentType];
  if (!extension) return { gone: true };
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length === 0 || body.length > MAX_BYTES) return { gone: true };
  const key = `orgs/${orgId}/content/${createHash('sha256').update(url).digest('hex').slice(0, 32)}.${extension}`;
  const { uploadUrl, publicUrl } = createR2PresignedUpload(r2, { key });
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    body,
    headers: { 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!put.ok) throw new Error(`UPLOAD_${put.status}`);
  return { publicUrl };
}

const pages = JSON.parse(await readFile(importPath, 'utf8')) as Page[];
const IMG = /<img\b[^>]*?\ssrc="([^"]+)"[^>]*>/g;
const urls = new Set<string>();
for (const page of pages) for (const match of page.body.matchAll(IMG)) if (sourceFor(match[1]!)) urls.add(match[1]!);
const pending = [...urls].filter((url) => !done[url]);
process.stdout.write(`pages=${pages.length} ownImages=${urls.size} pending=${pending.length}\n`);

let cursor = 0;
let completed = 0;
const errors: Record<string, string> = {};
async function worker(): Promise<void> {
  while (cursor < pending.length) {
    const url = pending[cursor++]!;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        done[url] = await copy(url, sourceFor(url)!);
        delete errors[url];
        break;
      } catch (error) {
        errors[url] = error instanceof Error ? error.message : 'UNKNOWN';
        await new Promise((wait) => setTimeout(wait, 1000 * attempt));
      }
    }
    completed += 1;
    if (completed % 250 === 0) {
      await writeFile(checkpointPath, JSON.stringify(done));
      process.stdout.write(`processed ${completed}/${pending.length}\n`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
await writeFile(checkpointPath, JSON.stringify(done));

let removed = 0;
let rewritten = 0;
for (const page of pages) {
  page.body = page.body
    // WordPress caption blocks around a missing image go with it.
    .replace(/<div[^>]*class="wp-caption[^"]*"[^>]*>\s*(<img\b[^>]*>)\s*<p class="wp-caption-text">[\s\S]*?<\/p>\s*<\/div>/g, (whole, img: string) => {
      const url = /\ssrc="([^"]+)"/.exec(img)?.[1];
      const outcome = url ? done[url] : undefined;
      return outcome && 'gone' in outcome ? '' : whole;
    })
    .replace(IMG, (tag, url: string) => {
      const outcome = done[url];
      if (!outcome) return tag;
      if ('gone' in outcome) {
        removed += 1;
        return '';
      }
      rewritten += 1;
      return tag.replace(url, outcome.publicUrl);
    });
}
await writeFile(importPath, JSON.stringify(pages));
const gone = Object.values(done).filter((outcome) => 'gone' in outcome).length;
process.stdout.write(`${JSON.stringify({ copied: Object.keys(done).length - gone, gone, retryLater: Object.keys(errors).length, rewritten, removed })}\n`);
