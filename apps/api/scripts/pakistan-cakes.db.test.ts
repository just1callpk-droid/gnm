import { describe, expect, it } from 'vitest';
import { Collection, Product } from '@gnm/db';
import { useTestDatabase } from '../test/db.js';
import { importPakistanCakes, pakistanCakes, type CopiedImage } from './pakistan-cakes.js';

useTestDatabase();

const RATE = 75_180_000; // 1 AED = 75.18 PKR
const copyImage = async (url: string): Promise<CopiedImage> => {
  const name = url.split('/').pop()!;
  return { sourceUrl: `https://r2.test/orgs/org_a/products/${name}`, storageKey: `orgs/org_a/products/${name}`, originUrl: url };
};

async function seedCollection(orgId: string, path: string, productSlugs: string[] = ['existing-cake']): Promise<void> {
  await Collection.create({ orgId, slug: path.slice(1).replaceAll('/', '--'), path, title: path, productSlugs, source: { kind: 'CMS' } });
}

describe('importPakistanCakes', () => {
  it('creates every cake with its exact PKR price, an AED base price and copied images', async () => {
    const result = await importPakistanCakes('org_a', { pkrPerAedMicros: RATE, copyImage });

    expect(result.created).toHaveLength(pakistanCakes.length);
    const threeMilk = await Product.findOne({ orgId: 'org_a', slug: 'three-milk-cake' }).lean();
    expect(threeMilk).toMatchObject({ title: 'Three Milk Cake', status: 'ACTIVE', productType: 'Cakes' });
    expect(threeMilk!.variants[0]).toMatchObject({
      title: '2.5 lb',
      price: { amountMinor: 3400, currency: 'AED' }, // 2,500 PKR / 75.18 = 33.25 → rounded up to AED 34
      marketPrices: [{ marketCode: 'PK', amountMinor: 250_000, currency: 'PKR' }],
    });
    expect(threeMilk!.media[0]).toMatchObject({
      sourceUrl: 'https://r2.test/orgs/org_a/products/1779285907587.jpg',
      originUrl: 'https://g-cdn.blinkco.io/ordering-system/56109/dish_image/1779285907587.jpg',
      position: 0,
    });
    expect(threeMilk!.tags).toEqual(expect.arrayContaining(['cakes', 'pakistan--cakes', 'vanilla-cakes']));
  });

  it('adds the cakes to the top of existing categories and never creates new categories', async () => {
    await seedCollection('org_a', '/cakes');
    await seedCollection('org_a', '/red-velvet-cakes');

    const result = await importPakistanCakes('org_a', { pkrPerAedMicros: RATE, copyImage });

    const cakes = await Collection.findOne({ orgId: 'org_a', path: '/cakes' }).lean();
    expect(cakes!.productSlugs).toHaveLength(pakistanCakes.length + 1);
    expect(cakes!.productSlugs[0]).toBe('three-milk-cake');
    expect(cakes!.productSlugs.at(-1)).toBe('existing-cake');
    const redVelvet = await Collection.findOne({ orgId: 'org_a', path: '/red-velvet-cakes' }).lean();
    expect(redVelvet!.productSlugs).toEqual(['red-velvet-cake', 'existing-cake']);
    expect(await Collection.countDocuments({ orgId: 'org_a' })).toBe(2);
    expect(result.missingCollections).toContain('/chocolate-cakes');
  });

  it('is safe to run twice and leaves existing products and other organisations alone', async () => {
    await seedCollection('org_a', '/cakes');
    await seedCollection('org_b', '/cakes');
    await Product.create({
      orgId: 'org_a', slug: 'nutella-cake', title: 'Keep me', status: 'DRAFT', source: { kind: 'CMS' },
      variants: [{ sku: 'KEEP-1', title: 'Default', price: { amountMinor: 100, currency: 'AED' } }],
    });

    await importPakistanCakes('org_a', { pkrPerAedMicros: RATE, copyImage });
    const second = await importPakistanCakes('org_a', { pkrPerAedMicros: RATE, copyImage });

    expect(second.created).toEqual([]);
    expect(await Product.countDocuments({ orgId: 'org_a' })).toBe(pakistanCakes.length);
    expect(await Product.findOne({ orgId: 'org_a', slug: 'nutella-cake' }).lean()).toMatchObject({ title: 'Keep me', status: 'DRAFT' });
    const cakes = await Collection.findOne({ orgId: 'org_a', path: '/cakes' }).lean();
    expect(new Set(cakes!.productSlugs).size).toBe(cakes!.productSlugs.length);
    expect((await Collection.findOne({ orgId: 'org_b', path: '/cakes' }).lean())!.productSlugs).toEqual(['existing-cake']);
    expect(await Product.countDocuments({ orgId: 'org_b' })).toBe(0);
  });
});
