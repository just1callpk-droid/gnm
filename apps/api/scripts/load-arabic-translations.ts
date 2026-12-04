/**
 * Reads Arabic product and category names from the Arabic capture (../site/ar) and stores them as
 * `translations.ar` on products and collections. English stays in the main fields.
 * Usage: pnpm i18n:ar
 */
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { Collection, connectDatabase, disconnectDatabase, Product } from '@gnm/db';
import { productSlugFromPath } from '@gnm/shared';

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

const arabicRoot = resolve(import.meta.dirname, '../../../../site/ar');
const BATCH = 500;

const decode = (value: string) =>
  value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_match, code: string) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/\\(["\\/])/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
const rebrand = (value: string) => value.replace(/اف ان بي|إف إن بي|\bFNP\b/g, 'giftsnmoments');

async function pages(directory: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'gift' && !entry.name.startsWith('_')) found.push(...(await pages(path)));
    } else if (entry.name === 'index.html') {
      found.push(path);
    }
  }
  return found;
}

const productTitles = new Map<string, string>();
const collectionTitles = new Map<string, string>();
for (const file of await pages(arabicRoot)) {
  const html = await readFile(file, 'utf8');
  for (const match of html.matchAll(/\\"productName\\":\\"((?:[^"\\]|\\\\.)*?)\\"[^{}]*?\\"url\\":\\"(\/gift\/[^"\\]+)/g)) {
    const title = rebrand(decode(match[1]!));
    if (title && /[\u0600-\u06FF]/.test(title)) productTitles.set(productSlugFromPath(match[2]!.replace(/^\/gift\//, '')), title);
  }
  const heading = /<(?:h1|h2|p|span)[^>]*class="[^"]*text-\[1\.375rem\][^"]*"[^>]*>([^<]+)</.exec(html)?.[1];
  const fallback = /<title>([^<]*)<\/title>/.exec(html)?.[1]?.split(/\s+[-|–]\s+/)[0];
  const title = rebrand(decode(heading ?? fallback ?? ''));
  const path = `/${relative(arabicRoot, dirname(file)).split('/').join('/')}`;
  if (title && /[\u0600-\u06FF]/.test(title) && path !== '/') collectionTitles.set(path, title.slice(0, 200));
}

await connectDatabase(mongoUri);
try {
  const productOps = [...productTitles].map(([slug, title]) => ({
    updateOne: { filter: { orgId, slug }, update: { $set: { 'translations.ar.title': title.slice(0, 240) } } },
  }));
  let products = 0;
  for (let index = 0; index < productOps.length; index += BATCH) {
    products += (await Product.bulkWrite(productOps.slice(index, index + BATCH), { ordered: false })).matchedCount;
  }
  const collectionOps = [...collectionTitles].map(([path, title]) => ({
    updateOne: { filter: { orgId, path }, update: { $set: { 'translations.ar.title': title } } },
  }));
  let collections = 0;
  for (let index = 0; index < collectionOps.length; index += BATCH) {
    collections += (await Collection.bulkWrite(collectionOps.slice(index, index + BATCH), { ordered: false })).matchedCount;
  }
  process.stdout.write(`${JSON.stringify({ productNames: productTitles.size, productsMatched: products, collectionNames: collectionTitles.size, collectionsMatched: collections })}\n`);
} finally {
  await disconnectDatabase();
}
