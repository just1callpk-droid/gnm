/**
 * Copies every product image that is not yet in R2 into the bucket (once per unique source URL),
 * then points product media at the R2 public URL. Resumable: progress is checkpointed to
 * data/media-migration.json. Usage: pnpm media:migrate
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { connectDatabase, disconnectDatabase, Product } from '@gnm/db';
import { createR2PresignedUpload, type R2UploadConfiguration } from '@gnm/integrations';

const env = process.env;
const orgId = env.STOREFRONT_ORG_ID;
const required = ['MONGODB_URI', 'STOREFRONT_ORG_ID', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'];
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
const publicBase = r2.publicBaseUrl.replace(/\/$/, '');
const checkpointPath = resolve('data/media-migration.json');
const CONCURRENCY = 16;
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(['static-assets-prod.fnp.ae', 'static-assets-prod.fnp.qa', 'www.fnp.ae']);

type Done = Record<string, { key: string; publicUrl: string }>;
const done: Done = await readFile(checkpointPath, 'utf8').then((text) => JSON.parse(text) as Done).catch(() => ({}));
let dirty = 0;
async function saveCheckpoint(): Promise<void> {
  await writeFile(checkpointPath, JSON.stringify(done));
  dirty = 0;
}

function objectKey(sourceUrl: string): string {
  const url = new URL(sourceUrl);
  const name = url.pathname.split('/').pop() ?? '';
  const safe = /^[A-Za-z0-9._-]{1,120}$/.test(name) ? name : `${createHash('sha256').update(sourceUrl).digest('hex').slice(0, 32)}.img`;
  return `orgs/${orgId}/products/${safe}`;
}

async function copyOne(sourceUrl: string): Promise<void> {
  const url = new URL(sourceUrl);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) throw new Error('HOST_NOT_ALLOWED');
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(30_000),
    headers: { accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5' },
  });
  if (!response.ok) throw new Error(`DOWNLOAD_${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length === 0 || body.length > MAX_BYTES) throw new Error('BAD_SIZE');
  const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
  if (!contentType.startsWith('image/')) throw new Error('NOT_IMAGE');
  const key = objectKey(sourceUrl);
  const { uploadUrl, publicUrl } = createR2PresignedUpload(r2, { key });
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    body,
    headers: { 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!put.ok) throw new Error(`UPLOAD_${put.status}`);
  done[sourceUrl] = { key, publicUrl };
  dirty += 1;
  if (dirty >= 200) await saveCheckpoint();
}

await connectDatabase(env.MONGODB_URI!);
const products = await Product.find({ orgId }, { media: 1 }).lean();
const sources = new Set<string>();
for (const product of products) {
  for (const media of product.media as Array<{ sourceUrl?: string; originUrl?: string }>) {
    const origin = media.originUrl ?? media.sourceUrl;
    if (origin && !origin.startsWith(publicBase)) sources.add(origin);
  }
}
const pending = [...sources].filter((source) => !done[source]);
process.stdout.write(`products=${products.length} uniqueImages=${sources.size} alreadyCopied=${sources.size - pending.length} toCopy=${pending.length}\n`);

const failures: Record<string, string> = {};
let cursor = 0;
let completed = 0;
async function worker(): Promise<void> {
  while (cursor < pending.length) {
    const source = pending[cursor++]!;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await copyOne(source);
        delete failures[source];
        break;
      } catch (error) {
        failures[source] = error instanceof Error ? error.message : 'UNKNOWN';
        if (failures[source] === 'HOST_NOT_ALLOWED' || failures[source] === 'DOWNLOAD_404') break;
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000 * attempt));
      }
    }
    completed += 1;
    if (completed % 500 === 0) process.stdout.write(`copied ${completed}/${pending.length}\n`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
await saveCheckpoint();

// Repoint product media at R2 (keeps the original URL in originUrl).
const updates: Parameters<typeof Product.bulkWrite>[0] = [];
for (const product of products) {
  const media = product.media as Array<{ sourceUrl?: string; originUrl?: string; storageKey?: string; alt?: string; position?: number }>;
  let changed = false;
  const next = media.map((item) => {
    const origin = item.originUrl ?? item.sourceUrl;
    const copied = origin ? done[origin] : undefined;
    if (!copied || item.sourceUrl === copied.publicUrl) return item;
    changed = true;
    return { ...item, sourceUrl: copied.publicUrl, storageKey: copied.key, originUrl: origin };
  });
  if (changed) updates.push({ updateOne: { filter: { orgId, _id: product._id }, update: { $set: { media: next } } } });
}
for (let index = 0; index < updates.length; index += 500) {
  await Product.bulkWrite(updates.slice(index, index + 500), { ordered: false });
}
await disconnectDatabase();
const failureCounts: Record<string, number> = {};
for (const reason of Object.values(failures)) failureCounts[reason] = (failureCounts[reason] ?? 0) + 1;
process.stdout.write(`${JSON.stringify({ copied: Object.keys(done).length, productsUpdated: updates.length, failed: Object.keys(failures).length, failureCounts }, null, 2)}\n`);
