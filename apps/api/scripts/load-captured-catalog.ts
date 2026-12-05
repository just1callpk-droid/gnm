/**
 * Loads the discovered catalog (data/catalog-import.json) and categories (data/collections-import.json)
 * into MongoDB. Idempotent: products upsert by { orgId, slug }, collections by { orgId, slug }.
 * Base prices stay in AED; other markets are priced by the pricing engine.
 * Usage: pnpm catalog:load   (after pnpm catalog:import)
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Collection, connectDatabase, disconnectDatabase, Product } from '@gnm/db';
import { deriveFilterValues, productInputSchema, productSlugFromPath, type FacetVocabulary } from '@gnm/shared';

interface CapturedProduct {
  externalId: string;
  slug: string;
  title: string;
  description: string;
  productType: string;
  vendor: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  variants: unknown;
  personalizationFields: unknown;
  media: Array<{ sourceUrl: string; alt: string; position: number }>;
  collections: string[];
  category?: { l1?: string; l2?: string } | null;
  source: { sourcePath: string };
}

interface CapturedCollection {
  slug: string;
  path: string;
  title: string;
  description: string;
  productIds: string[];
}

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');

const BATCH = 500;
const [products, collections] = await Promise.all([
  readFile(resolve('data/catalog-import.json'), 'utf8').then((text) => JSON.parse(text) as CapturedProduct[]),
  readFile(resolve('data/collections-import.json'), 'utf8').then((text) => JSON.parse(text) as CapturedCollection[]),
]);

// Listing filters (pnpm facets:discover); without the file products load without filter values.
const facets = await readFile(resolve('data/facets-import.json'), 'utf8')
  .then((text) => JSON.parse(text) as FacetVocabulary & { collections: Record<string, string[]> })
  .catch(() => null);

// Images already copied to R2 (pnpm media:migrate) keep pointing at R2 on reload.
const copiedMedia = await readFile(resolve('data/media-migration.json'), 'utf8')
  .then((text) => JSON.parse(text) as Record<string, { key: string; publicUrl: string }>)
  .catch(() => ({}) as Record<string, { key: string; publicUrl: string }>);

await connectDatabase(mongoUri);
const importedAt = new Date();
const slugByExternalId = new Map<string, string>();
const rejected: Array<{ slug: string; issue: string }> = [];
const productOps: Parameters<typeof Product.bulkWrite>[0] = [];

for (const source of products) {
  const parsed = productInputSchema.safeParse({
    title: source.title,
    slug: productSlugFromPath(source.slug),
    description: source.description,
    status: source.status,
    productType: source.productType,
    vendor: 'giftsnmoments',
    tags: source.collections.slice(0, 50),
    variants: source.variants,
    personalizationFields: source.personalizationFields,
    media: source.media.map(({ sourceUrl, alt, position }) => ({
      sourceUrl: copiedMedia[sourceUrl]?.publicUrl ?? sourceUrl,
      alt,
      position,
    })),
  });
  if (!parsed.success) {
    rejected.push({ slug: source.slug, issue: parsed.error.issues[0]?.message ?? 'invalid' });
    continue;
  }
  slugByExternalId.set(source.externalId || source.slug, parsed.data.slug);
  productOps.push({
    updateOne: {
      filter: { orgId, slug: parsed.data.slug },
      update: {
        $set: {
          ...parsed.data,
          media: parsed.data.media.map((item, index) => {
            const origin = source.media[index]?.sourceUrl;
            const copied = origin ? copiedMedia[origin] : undefined;
            return copied ? { ...item, storageKey: copied.key, originUrl: origin } : item;
          }),
          source: { kind: 'CAPTURED_FNP', externalId: source.externalId, sourcePath: source.source.sourcePath, importedAt },
          ...(facets
            ? {
                filterValues: deriveFilterValues(
                  { title: parsed.data.title, productType: parsed.data.productType, tags: parsed.data.tags, category: source.category ?? null },
                  facets,
                ),
              }
            : {}),
        },
        $setOnInsert: { orgId },
      },
      upsert: true,
    },
  });
}

let productsWritten = 0;
for (let index = 0; index < productOps.length; index += BATCH) {
  const result = await Product.bulkWrite(productOps.slice(index, index + BATCH), { ordered: false });
  productsWritten += result.upsertedCount + result.matchedCount;
}

const collectionOps: Parameters<typeof Collection.bulkWrite>[0] = collections.map((collection) => ({
  updateOne: {
    filter: { orgId, slug: collection.slug },
    update: {
      $set: {
        path: collection.path,
        title: collection.title,
        description: collection.description,
        productSlugs: collection.productIds
          .map((id) => slugByExternalId.get(id))
          .filter((slug): slug is string => Boolean(slug)),
        source: { kind: 'CAPTURED_FNP', sourcePath: collection.path, importedAt },
        ...(facets?.collections[collection.path] ? { facets: facets.collections[collection.path] } : {}),
      },
      $setOnInsert: { orgId, active: true },
    },
    upsert: true,
  },
}));
for (let index = 0; index < collectionOps.length; index += BATCH) {
  await Collection.bulkWrite(collectionOps.slice(index, index + BATCH), { ordered: false });
}

const [productCount, collectionCount] = await Promise.all([
  Product.countDocuments({ orgId }),
  Collection.countDocuments({ orgId }),
]);
await disconnectDatabase();
process.stdout.write(
  `${JSON.stringify({ discovered: products.length, productsWritten, rejected: rejected.length, rejectedSample: rejected.slice(0, 5), collections: collections.length, productCount, collectionCount }, null, 2)}\n`,
);
