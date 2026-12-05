/**
 * Gives every product its listing filter values and every captured collection its filter sections,
 * from data/facets-import.json (pnpm facets:discover). Only `Product.filterValues` and
 * `Collection.facets` are written; prices, titles and admin edits stay as they are.
 * Usage: pnpm catalog:filters            (dry run: prints what would change)
 *        pnpm catalog:filters --commit
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Collection, connectDatabase, disconnectDatabase, Product } from '@gnm/db';
import { deriveFilterValues, productSlugFromPath, type FacetVocabulary } from '@gnm/shared';

interface CapturedProduct {
  slug: string;
  category?: { l1?: string; l2?: string } | null;
}

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
const commit = process.argv.includes('--commit');
const BATCH = 500;

const [facets, captured] = await Promise.all([
  readFile(resolve('data/facets-import.json'), 'utf8').then(
    (text) => JSON.parse(text) as FacetVocabulary & { collections: Record<string, string[]> },
  ),
  readFile(resolve('data/catalog-import.json'), 'utf8').then((text) => JSON.parse(text) as CapturedProduct[]),
]);
const categoryBySlug = new Map(captured.map((product) => [productSlugFromPath(product.slug), product.category ?? null]));

await connectDatabase(mongoUri);
const products = await Product.find({ orgId }, { slug: 1, title: 1, productType: 1, tags: 1, filterValues: 1 }).lean();
const productOps: Parameters<typeof Product.bulkWrite>[0] = [];
let unchanged = 0;
for (const product of products) {
  const filterValues = deriveFilterValues(
    { title: product.title, productType: product.productType, tags: product.tags, category: categoryBySlug.get(product.slug) ?? null },
    facets,
  ).sort();
  if (JSON.stringify(filterValues) === JSON.stringify([...(product.filterValues ?? [])].sort())) {
    unchanged += 1;
    continue;
  }
  productOps.push({ updateOne: { filter: { orgId, _id: product._id }, update: { $set: { filterValues } } } });
}

const collectionOps: Parameters<typeof Collection.bulkWrite>[0] = Object.entries(facets.collections).map(([path, ids]) => ({
  updateOne: { filter: { orgId, path }, update: { $set: { facets: ids } } },
}));

let productsUpdated = 0;
let collectionsMatched = 0;
if (commit) {
  for (let index = 0; index < productOps.length; index += BATCH) {
    productsUpdated += (await Product.bulkWrite(productOps.slice(index, index + BATCH), { ordered: false })).modifiedCount;
  }
  for (let index = 0; index < collectionOps.length; index += BATCH) {
    collectionsMatched += (await Collection.bulkWrite(collectionOps.slice(index, index + BATCH), { ordered: false })).matchedCount;
  }
}
await disconnectDatabase();
process.stdout.write(
  `${JSON.stringify({ commit, products: products.length, toUpdate: productOps.length, unchanged, productsUpdated, capturedListings: collectionOps.length, collectionsMatched }, null, 2)}\n`,
);
