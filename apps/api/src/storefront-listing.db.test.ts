import { beforeEach, describe, expect, it } from 'vitest';
import { Collection, PricingMarket, Product } from '@gnm/db';
import { useTestDatabase } from '../test/db.js';
import { createMongoStorefrontCatalogService } from './app.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoStorefrontCatalogService();

function product(org: string, slug: string, priceMinor: number, filterValues: string[]) {
  return {
    orgId: org, title: slug, slug, description: '', status: 'ACTIVE', productType: 'Cakes', vendor: 'giftsnmoments',
    tags: [], filterValues, storeIds: [], personalizationFields: [], media: [], source: { kind: 'CMS' },
    variants: [{ sku: slug.toUpperCase(), title: 'Default', price: { amountMinor: priceMinor, currency: 'AED' } }],
  };
}

beforeEach(async () => {
  await PricingMarket.create([{ orgId, code: 'AE', name: 'UAE', currency: 'AED', baseCurrency: 'AED', base: true, rateMode: 'MANUAL', rateMicros: 1_000_000 }]);
  await Product.create([
    product(orgId, 'red-velvet', 10_900, ['OCCASION:Birthday', 'FLAVOUR:RED VELVET', 'category_hierarchy:Cakes']),
    product(orgId, 'mono', 6_900, ['OCCASION:Birthday', 'OCCASION:Anniversary', 'FLAVOUR:RED VELVET', 'category_hierarchy:Cakes']),
    product(orgId, 'combo', 29_900, ['OCCASION:Anniversary', 'category_hierarchy:Combos']),
    product('org_b', 'other-org', 100, ['OCCASION:Birthday']),
  ] as unknown as Parameters<typeof Product.create>[0]);
  await Collection.create([
    { orgId, slug: 'red-velvet-cakes', path: '/red-velvet-cakes', title: 'Red Velvet', productSlugs: ['red-velvet', 'mono', 'combo', 'other-org'], facets: ['category_hierarchy', 'price', 'OCCASION', 'FLAVOUR'], source: { kind: 'CMS' } },
  ]);
});

describe('storefront collection listing', () => {
  it('returns sidebar facets for the whole collection and only this org', async () => {
    const page = await service.getCollection(orgId, '/red-velvet-cakes', 'AE', { limit: 48, offset: 0 });
    expect(page!.total).toBe(3);
    expect(page!.products.map((item) => item.slug)).toEqual(['red-velvet', 'mono', 'combo']);
    expect(page!.facets!.map((group) => group.id)).toEqual(['category_hierarchy', 'price', 'OCCASION', 'FLAVOUR']);
    expect(page!.facets!.find((group) => group.id === 'OCCASION')!.options.map((option) => [option.value, option.count])).toEqual([
      ['Anniversary', 2],
      ['Birthday', 2],
    ]);
  });

  it('filters, sorts and pages the matching products', async () => {
    const page = await service.getCollection(orgId, '/red-velvet-cakes', 'AE', { limit: 1, offset: 0 }, undefined, {
      selection: { values: { OCCASION: ['Birthday', 'Anniversary'] }, price: { max: 200 } },
      sort: 'price_low',
    });
    expect(page!.total).toBe(2);
    expect(page!.products.map((item) => item.slug)).toEqual(['mono']);
    expect(page!.sort).toBe('price_low');
  });
});

describe('storefront product search', () => {
  it('ranks title matches first, matches singular words and shows country copies once', async () => {
    await Product.create([
      { ...product(orgId, 'a-cake-with-flowers-tag', 5_000, []), title: 'Almond Cake', tags: ['flowers-n-cakes'] },
      { ...product(orgId, 'pink-flower-bouquet', 9_000, []), title: 'Pink Flower Bouquet' },
      { ...product(orgId, 'bahrain--pink-flower-bouquet', 9_000, []), title: 'Pink Flower Bouquet' },
      { ...product(orgId, 'flowers-box', 8_000, []), title: 'Flowers Box' },
    ] as unknown as Parameters<typeof Product.create>[0]);
    const found = await service.list(orgId, { limit: 8, marketCode: 'AE', query: 'flowers' });
    expect(found.map((item) => item.slug)).toEqual(['flowers-box', 'pink-flower-bouquet', 'a-cake-with-flowers-tag']);
  });
});
