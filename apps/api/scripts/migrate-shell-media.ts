/**
 * Copies images referenced by the captured homepage/header/footer (carousel banners, icons, flags)
 * from the old store's hosts into R2 and rewrites apps/web/src/storefront/generated/** to the R2 URLs.
 * Resumable: checkpoint in data/shell-media-migration.json. Usage: node --env-file=.env --import tsx apps/api/scripts/migrate-shell-media.ts --commit
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createR2PresignedUpload, type R2UploadConfiguration } from '@gnm/integrations';

const env = process.env;
const orgId = env.STOREFRONT_ORG_ID;
const missing = ['STOREFRONT_ORG_ID', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'].filter((n) => !env[n]);
if (missing.length) throw new Error(`Missing env: ${missing.join(', ')}`);
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');
const r2: R2UploadConfiguration = {
  accountId: env.R2_ACCOUNT_ID!, accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
  bucket: env.R2_BUCKET!, publicBaseUrl: env.R2_PUBLIC_BASE_URL!,
};
const root = resolve(import.meta.dirname, '../../..');
const generated = resolve(root, 'apps/web/src/storefront/generated');
const files = ['home', 'header', 'footer', 'ar/home', 'ar/header', 'ar/footer'].map((f) => resolve(generated, `${f}.ts`));
const checkpointPath = resolve(root, 'data/shell-media-migration.json');
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
type Outcome = { publicUrl: string } | { gone: true };
const done: Record<string, Outcome> = await readFile(checkpointPath, 'utf8').then((t) => JSON.parse(t) as Record<string, Outcome>).catch(() => ({}));
const URL_RE = /https:\/\/[A-Za-z0-9.-]*fnp\.[a-z]+\/[^"\\\s,)]+/g;

async function copy(url: string): Promise<Outcome> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { accept: 'image/*' } });
  if ([403, 404, 410].includes(res.status)) return { gone: true };
  if (!res.ok) throw new Error(`DOWNLOAD_${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
  const ext = EXT[type];
  const body = Buffer.from(await res.arrayBuffer());
  if (!ext || !body.length || body.length > 15 * 1024 * 1024) return { gone: true };
  const key = `orgs/${orgId}/shell/${createHash('sha256').update(url).digest('hex').slice(0, 32)}.${ext}`;
  const { uploadUrl, publicUrl } = createR2PresignedUpload(r2, { key });
  const put = await fetch(uploadUrl, { method: 'PUT', body, headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' }, signal: AbortSignal.timeout(60_000) });
  if (!put.ok) throw new Error(`UPLOAD_${put.status}`);
  return { publicUrl };
}

const texts = new Map(await Promise.all(files.map(async (f) => [f, await readFile(f, 'utf8')] as const)));
const urls = new Set<string>();
for (const text of texts.values()) for (const m of text.matchAll(URL_RE)) urls.add(m[0]);
const pending = [...urls].filter((u) => !done[u]);
process.stdout.write(`urls=${urls.size} toCopy=${pending.length}\n`);
let cursor = 0;
const failed: Record<string, string> = {};
await Promise.all(Array.from({ length: 12 }, async () => {
  while (cursor < pending.length) {
    const url = pending[cursor++]!;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try { done[url] = await copy(url); delete failed[url]; break; }
      catch (e) { failed[url] = e instanceof Error ? e.message : 'UNKNOWN'; await new Promise((r) => setTimeout(r, 1000 * attempt)); }
    }
  }
}));
await writeFile(checkpointPath, JSON.stringify(done));
let replaced = 0;
for (const [file, text] of texts) {
  const next = text.replace(URL_RE, (u) => { const o = done[u]; if (o && 'publicUrl' in o) { replaced += 1; return o.publicUrl; } return u; });
  if (next !== text) await writeFile(file, next);
}
const gone = Object.values(done).filter((o) => 'gone' in o).length;
process.stdout.write(`${JSON.stringify({ uploaded: Object.values(done).length - gone, gone, replaced, failed: Object.keys(failed).length, failures: failed }, null, 1)}\n`);
