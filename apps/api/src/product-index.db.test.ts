import { beforeEach, describe, expect, it } from 'vitest';
import { InventoryLevel, Product } from '@gnm/db';
import type { Actor, Permission } from '@gnm/shared';
import { useTestDatabase } from '../test/db.js';
import { createMongoProductIndexService } from './product-index.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoProductIndexService();
const noScope = { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: [] };

function actor(permissions: readonly Permission[] = ['catalog.view'], scope: Partial<Actor['scope']> = { all: true }): Actor {
  return { userId: 'staff_1', membershipId: 'm_1', permissions: [...permissions], scope: { ...noScope, ...scope } };
}

function product(org: string, title: string, overrides: Record<string, unknown> = {}) {
  return {
    orgId: org, title, slug: title.toLowerCase().replaceAll(' ', '-'), description: '', status: 'ACTIVE', productType: 'Flowers',
    vendor: 'giftsnmoments', tags: [], storeIds: ['store_dxb'], personalizationFields: [], source: { kind: 'CMS' },
    media: [{ sourceUrl: `https://cdn.example/${title}.jpg`, alt: title, position: 0 }],
    variants: [{ sku: `${title.toUpperCase().replaceAll(' ', '-')}-1`, title: 'Default', price: { amountMinor: 10_000, currency: 'AED' } }],
    ...overrides,
  };
}

beforeEach(async () => {
  await Product.create([
    product(orgId, 'Red Roses', { tags: ['valentine', 'roses'] }),
    product(orgId, 'Chocolate Cake', { productType: 'Cakes', vendor: 'Bakery', status: 'DRAFT', media: [] }),
    product(orgId, 'Tulip Box', { status: 'ARCHIVED', storeIds: ['store_khi'] }),
    product(orgId, 'White Lilies', {
      media: [{ sourceUrl: 'https://cdn.example/second.jpg', alt: '', position: 1 }, { sourceUrl: 'https://cdn.example/first.jpg', alt: '', position: 0 }],
      variants: [
        { sku: 'LILY-6', title: '6 stems', price: { amountMinor: 8_000, currency: 'AED' }, inventoryTracked: true },
        { sku: 'LILY-12', title: '12 stems', price: { amountMinor: 14_000, currency: 'AED' }, inventoryTracked: true },
      ],
    }),
    product('org_b', 'Red Roses Org B'),
  ] as unknown as Parameters<typeof Product.create>[0]);
  const lilies = await Product.findOne({ orgId, title: 'White Lilies' }).lean();
  await InventoryLevel.create([
    { orgId, productId: lilies!._id.toString(), variantSku: 'LILY-6', locationId: 'loc_1', onHand: 10, reserved: 3, reorderPoint: 0 },
    { orgId, productId: lilies!._id.toString(), variantSku: 'LILY-12', locationId: 'loc_2', onHand: 4, reserved: 0, reorderPoint: 0 },
  ]);
});

describe('admin product index', () => {
  it('returns a page of rows with thumbnail, price, variant count and stock, plus tab counts and facets', async () => {
    const result = await service.search(orgId, actor(), { sort: 'title-asc', page: 1, pageSize: 2 });
    expect(result.total).toBe(4);
    expect(result.items.map((row) => row.title)).toEqual(['Chocolate Cake', 'Red Roses']);
    expect(result.items[1]).toMatchObject({
      status: 'ACTIVE', imageUrl: 'https://cdn.example/Red Roses.jpg', variantCount: 1, sku: 'RED-ROSES-1',
      price: { amountMinor: 10_000, currency: 'AED' }, inventory: { tracked: false },
    });
    expect(result.items[0]).not.toHaveProperty('imageUrl');
    expect(result.counts).toEqual({ all: 4, ACTIVE: 2, DRAFT: 1, ARCHIVED: 1 });
    expect(result.facets.productTypes).toEqual(['Cakes', 'Flowers']);
    expect(result.facets.vendors).toEqual(['Bakery', 'giftsnmoments']);
    expect(result.facets.tags).toEqual(['roses', 'valentine']);

    const second = await service.search(orgId, actor(), { sort: 'title-asc', page: 3, pageSize: 2 });
    expect(second.items).toEqual([]);
  });

  it('uses the lowest-position image and sums available stock across locations', async () => {
    const { items } = await service.search(orgId, actor(), { q: 'lilies' });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      imageUrl: 'https://cdn.example/first.jpg', variantCount: 2,
      price: { amountMinor: 8_000, currency: 'AED' }, inventory: { tracked: true, available: 11 },
    });
  });

  it('filters by search (title, SKU, tag), status, type, vendor and tag', async () => {
    const titles = async (input: Parameters<typeof service.search>[2]) =>
      (await service.search(orgId, actor(), { sort: 'title-asc', ...input })).items.map((row) => row.title);
    expect(await titles({ q: 'LILY-12' })).toEqual(['White Lilies']);
    expect(await titles({ q: 'valentine' })).toEqual(['Red Roses']);
    expect(await titles({ q: '(roses' })).toEqual([]);
    expect(await titles({ status: 'DRAFT' })).toEqual(['Chocolate Cake']);
    expect(await titles({ productType: 'Flowers' })).toEqual(['Red Roses', 'Tulip Box', 'White Lilies']);
    expect(await titles({ vendor: 'Bakery' })).toEqual(['Chocolate Cake']);
    expect(await titles({ tag: 'roses', status: 'ACTIVE' })).toEqual(['Red Roses']);
  });

  it("never returns another organization's products", async () => {
    const result = await service.search(orgId, actor(), { q: 'Org B' });
    expect(result.total).toBe(0);
    expect(result.counts.all).toBe(4);
  });

  it('limits store-scoped staff to their stores, including counts and facets', async () => {
    const result = await service.search(orgId, actor(['catalog.view'], { storeIds: ['store_khi'] }), {});
    expect(result.items.map((row) => row.title)).toEqual(['Tulip Box']);
    expect(result.counts).toEqual({ all: 1, ACTIVE: 0, DRAFT: 0, ARCHIVED: 1 });
    expect(result.facets.vendors).toEqual(['giftsnmoments']);
  });

  it('requires catalog.view', async () => {
    await expect(service.search(orgId, actor(['orders.view']), {})).rejects.toMatchObject({ status: 403 });
  });
});
