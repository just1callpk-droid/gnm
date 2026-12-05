import { describe, expect, it } from 'vitest';
import { buildApp, type CatalogService, type StorefrontCatalogService } from './app.js';

const unusedCatalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

function recordingCatalog(calls: Array<{ method: string; orgId: string; marketCode: string }>): StorefrontCatalogService {
  return {
    async list(orgId, input) {
      calls.push({ method: input.slugs ? `list:${input.slugs.join(',')}` : 'list', orgId, marketCode: input.marketCode });
      return [];
    },
    async getBySlug(orgId, _slug, marketCode) {
      calls.push({ method: 'get', orgId, marketCode });
      return null;
    },
    async getCollection(orgId, path, marketCode, page) {
      calls.push({ method: `collection:${path}:${page.limit}:${page.offset}`, orgId, marketCode });
      return path === '/roses'
        ? { collection: { slug: 'roses', path: '/roses', title: 'Roses', description: '' }, products: [], total: 0 }
        : null;
    },
  };
}

async function appWith(calls: Array<{ method: string; orgId: string; marketCode: string }>) {
  return buildApp({
    catalog: unusedCatalog,
    storefrontCatalog: recordingCatalog(calls),
    resolveSession: async () => null,
    resolveStorefront: async (host) => (host === 'shop.pk' ? { orgId: 'org_a' } : null),
  });
}

describe('storefront market pricing routes', () => {
  it('passes the requested market to the catalog', async () => {
    const calls: Array<{ method: string; orgId: string; marketCode: string }> = [];
    const app = await appWith(calls);
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/products?market=PK',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(list.statusCode).toBe(200);
    await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/products/roses?market=PK',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(calls).toEqual([
      { method: 'list', orgId: 'org_a', marketCode: 'PK' },
      { method: 'get', orgId: 'org_a', marketCode: 'PK' },
    ]);
    await app.close();
  });

  it('defaults to the base market', async () => {
    const calls: Array<{ method: string; orgId: string; marketCode: string }> = [];
    const app = await appWith(calls);
    await app.inject({ method: 'GET', url: '/api/v1/storefront/products', headers: { 'x-storefront-domain': 'shop.pk' } });
    expect(calls[0]?.marketCode).toBe('AE');
    await app.close();
  });

  it('rejects malformed market codes before the service call', async () => {
    const calls: Array<{ method: string; orgId: string; marketCode: string }> = [];
    const app = await appWith(calls);
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/products?market=pk;drop',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(response.statusCode).toBe(400);
    expect(calls).toEqual([]);
    await app.close();
  });

  it('serves a collection by path with market pricing and bounded paging', async () => {
    const calls: Array<{ method: string; orgId: string; marketCode: string }> = [];
    const app = await appWith(calls);
    const found = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/collections/by-path?path=%2Froses&market=PK&limit=500&offset=-4',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(found.statusCode).toBe(200);
    expect(found.json().data.collection.slug).toBe('roses');
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/collections/by-path?path=%2Fnope',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(missing.statusCode).toBe(404);
    const invalid = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/collections/by-path?path=roses%3Cscript%3E',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(calls).toEqual([
      { method: 'collection:/roses:100:0', orgId: 'org_a', marketCode: 'PK' },
      { method: 'collection:/nope:48:0', orgId: 'org_a', marketCode: 'AE' },
    ]);
    await app.close();
  });

  it('passes listing filters and sort to the catalog, dropping unknown values', async () => {
    const listings: unknown[] = [];
    const app = await buildApp({
      catalog: unusedCatalog,
      storefrontCatalog: {
        async list() { return []; },
        async getBySlug() { return null; },
        async getCollection(_orgId, _path, _market, _page, _locale, listing) { listings.push(listing); return null; },
      },
      resolveSession: async () => null,
      resolveStorefront: async (host) => (host === 'shop.pk' ? { orgId: 'org_a' } : null),
    });
    await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/collections/by-path?path=%2Fcakes&occasion=Birthday&occasion=Anniversary&category=Cakes%2FRed%20Velvet%20Cake&price=49-300&sort=price_low&evil=1',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/collections/by-path?path=%2Fcakes&sort=bogus&price=x',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(listings).toEqual([
      {
        selection: { values: { OCCASION: ['Birthday', 'Anniversary'], category_hierarchy: ['Cakes/Red Velvet Cake'] }, price: { min: 49, max: 300 } },
        sort: 'price_low',
      },
      { selection: { values: {} }, sort: 'relevance' },
    ]);
    await app.close();
  });

  it('fetches an explicit product list by slug, normalised and bounded', async () => {
    const calls: Array<{ method: string; orgId: string; marketCode: string }> = [];
    const app = await appWith(calls);
    const ok = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/products?market=PK&slugs=red-roses,bahrain--red-roses,red-roses',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(ok.statusCode).toBe(200);
    const tooMany = await app.inject({
      method: 'GET',
      url: `/api/v1/storefront/products?slugs=${Array.from({ length: 61 }, (_, index) => `p${index}`).join(',')}`,
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    const invalid = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/products?slugs=Red%20Roses',
      headers: { 'x-storefront-domain': 'shop.pk' },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(invalid.statusCode).toBe(400);
    expect(calls).toEqual([{ method: 'list:red-roses,bahrain--red-roses', orgId: 'org_a', marketCode: 'PK' }]);
    await app.close();
  });

  it('passes the Arabic locale through and rejects unknown languages', async () => {
    const locales: Array<string | undefined> = [];
    const app = await buildApp({
      catalog: unusedCatalog,
      storefrontCatalog: {
        async list(_orgId, input) { locales.push(input.locale); return []; },
        async getBySlug(_orgId, _slug, _market, locale) { locales.push(locale); return null; },
        async getCollection(_orgId, _path, _market, _page, locale) { locales.push(locale); return null; },
      },
      resolveSession: async () => null,
      resolveStorefront: async (host) => (host === 'shop.pk' ? { orgId: 'org_a' } : null),
    });
    const headers = { 'x-storefront-domain': 'shop.pk' };
    await app.inject({ method: 'GET', url: '/api/v1/storefront/products?lang=ar', headers });
    await app.inject({ method: 'GET', url: '/api/v1/storefront/products/roses?lang=ar', headers });
    await app.inject({ method: 'GET', url: '/api/v1/storefront/collections/by-path?path=%2Froses&lang=ar', headers });
    await app.inject({ method: 'GET', url: '/api/v1/storefront/products?lang=en', headers });
    const bad = await app.inject({ method: 'GET', url: '/api/v1/storefront/products?lang=fr', headers });
    expect(bad.statusCode).toBe(400);
    expect(locales).toEqual(['ar', 'ar', 'ar', undefined]);
    await app.close();
  });
});
