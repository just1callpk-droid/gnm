import { describe, expect, it } from 'vitest';
import { buildApp, type CatalogService, type StorefrontFeedService } from './app.js';

const catalog: CatalogService = {
  async list() { return []; }, async get() { return null; },
  async create() { throw new Error('not used'); }, async update() { throw new Error('not used'); },
};

describe('product feed route', () => {
  it('derives its tenant from the storefront domain', async () => {
    const calls: string[] = [];
    const feeds: StorefrontFeedService = {
      async list(orgId) {
        calls.push(orgId);
        return [{ id: 'p1', title: 'Gift', slug: 'gift', path: '/gift/gift', description: '', availability: 'in_stock', priceMinor: 1000, currency: 'AED', imageUrl: 'https://cdn.test/gift.jpg', brand: 'giftsnmoments' }];
      },
    };
    const app = await buildApp({
      catalog, feeds, resolveSession: async () => null,
      resolveStorefront: async (host) => host === 'shop.ae' ? { orgId: 'org_a' } : null,
    });
    const response = await app.inject({ method: 'GET', url: '/api/v1/storefront/feeds/products', headers: { 'x-storefront-domain': 'shop.ae' } });
    expect(response.statusCode).toBe(200);
    expect(response.json().data[0].currency).toBe('AED');
    expect(calls).toEqual(['org_a']);
    await app.close();
  });
});
