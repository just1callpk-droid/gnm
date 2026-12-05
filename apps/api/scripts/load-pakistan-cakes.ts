/**
 * Adds the owner's Pakistan cake range (scripts/pakistan-cakes.ts) to the catalog and cake categories.
 * Dry run by default; pass --commit to copy images to R2 and write. Usage: pnpm cakes:pk [--commit]
 */
import { Collection, connectDatabase, disconnectDatabase, PricingMarket, Product } from '@gnm/db';
import { createR2PresignedUpload, type R2UploadConfiguration } from '@gnm/integrations';
import { importPakistanCakes, pakistanCakes, type CopiedImage } from './pakistan-cakes.js';

const env = process.env;
const required = ['MONGODB_URI', 'STOREFRONT_ORG_ID', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'];
const missing = required.filter((name) => !env[name]);
if (missing.length) throw new Error(`Missing env: ${missing.join(', ')}`);
const orgId = env.STOREFRONT_ORG_ID!;
const commit = process.argv.includes('--commit');

const r2: R2UploadConfiguration = {
  accountId: env.R2_ACCOUNT_ID!,
  accessKeyId: env.R2_ACCESS_KEY_ID!,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
  bucket: env.R2_BUCKET!,
  publicBaseUrl: env.R2_PUBLIC_BASE_URL!,
};
const MAX_BYTES = 15 * 1024 * 1024;

async function copyImage(sourceUrl: string): Promise<CopiedImage> {
  const url = new URL(sourceUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'g-cdn.blinkco.io') throw new Error(`Image host not allowed: ${url.hostname}`);
  const name = url.pathname.split('/').pop() ?? '';
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(name)) throw new Error('Unexpected image file name');
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Image download failed (${response.status}) for ${name}`);
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) throw new Error(`Not an image: ${name}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length === 0 || body.length > MAX_BYTES) throw new Error(`Bad image size for ${name}`);
  const key = `orgs/${orgId}/products/pk-cake-${name}`;
  const { uploadUrl, publicUrl } = createR2PresignedUpload(r2, { key });
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    body,
    headers: { 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!put.ok) throw new Error(`R2 upload failed (${put.status}) for ${name}`);
  return { sourceUrl: publicUrl, storageKey: key, originUrl: sourceUrl };
}

await connectDatabase(env.MONGODB_URI!);
try {
  const pk = await PricingMarket.findOne({ orgId, code: 'PK' }).lean();
  if (!pk?.rateMicros) throw new Error('The PK pricing market has no exchange rate yet');

  if (!commit) {
    const slugs = pakistanCakes.map((cake) => cake.slug);
    const skus = pakistanCakes.map((cake) => cake.sku);
    const [slugClashes, skuClashes, collections] = await Promise.all([
      Product.find({ orgId, slug: { $in: slugs } }, { slug: 1 }).lean(),
      Product.find({ orgId, 'variants.sku': { $in: skus } }, { slug: 1 }).lean(),
      Collection.find({ orgId, path: { $in: [...new Set(pakistanCakes.flatMap((cake) => cake.collections))] } }, { path: 1 }).lean(),
    ]);
    process.stdout.write(`${JSON.stringify({
      dryRun: true,
      pkrPerAed: pk.rateMicros / 1_000_000,
      cakes: pakistanCakes.length,
      existingSlugs: slugClashes.map((product) => product.slug),
      existingSkus: skuClashes.map((product) => product.slug),
      collectionsFound: collections.map((collection) => collection.path),
    }, null, 2)}\n`);
  } else {
    const result = await importPakistanCakes(orgId, { pkrPerAedMicros: pk.rateMicros, copyImage });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  }
} finally {
  await disconnectDatabase();
}
