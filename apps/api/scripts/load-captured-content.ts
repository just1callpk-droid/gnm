/**
 * Loads captured content pages (data/content-import.json from scripts/discover-captured-content.mjs)
 * into ContentPage as PUBLISHED en-AE pages. Pages that already exist are left alone so edits made
 * in the admin survive a re-run; pass --refresh to overwrite them with the capture.
 * Usage: pnpm content:load
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { connectDatabase, ContentPage, disconnectDatabase } from '@gnm/db';

interface CapturedPage {
  slug: string;
  title: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
  publishedAt?: string;
}

const mongoUri = process.env.MONGODB_URI;
const orgId = process.env.STOREFRONT_ORG_ID;
if (!mongoUri || !orgId) throw new Error('MONGODB_URI and STOREFRONT_ORG_ID are required');
if (!process.argv.includes('--commit')) throw new Error('Refusing to write without --commit');
const refresh = process.argv.includes('--refresh');
const SLUG = /^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/;
const BATCH = 200;
const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);

const pages = JSON.parse(
  await readFile(resolve(import.meta.dirname, '../../../data/content-import.json'), 'utf8'),
) as CapturedPage[];

await connectDatabase(mongoUri);
let inserted = 0;
let updated = 0;
try {
  for (let index = 0; index < pages.length; index += BATCH) {
    const operations = pages.slice(index, index + BATCH).flatMap((page) => {
      if (!SLUG.test(page.slug) || page.slug.length > 200 || !page.title) return [];
      const at = page.publishedAt ? new Date(page.publishedAt) : new Date('2026-01-01T00:00:00Z');
      const fields = {
        title: page.title.slice(0, 300),
        body: page.body,
        status: 'PUBLISHED' as const,
        // Same limits as the admin page editor, so imported pages stay editable there.
        seoTitle: clip(page.seoTitle, 70),
        seoDescription: clip(page.seoDescription, 180),
        updatedAt: at,
      };
      return [{
        updateOne: {
          filter: { orgId, locale: 'en-AE', slug: page.slug },
          update: refresh
            ? { $set: fields, $setOnInsert: { orgId, locale: 'en-AE', slug: page.slug, createdAt: at } }
            : { $setOnInsert: { orgId, locale: 'en-AE', slug: page.slug, createdAt: at, ...fields } },
          upsert: true,
        },
      }];
    });
    const result = await ContentPage.bulkWrite(operations, { ordered: false, timestamps: false });
    inserted += result.upsertedCount;
    updated += result.modifiedCount;
  }
  process.stdout.write(`${JSON.stringify({ pages: pages.length, inserted, updated, refresh })}\n`);
} finally {
  await disconnectDatabase();
}
