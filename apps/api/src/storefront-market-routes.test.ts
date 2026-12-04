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
      calls.push({ method: 'list', orgId, marketCode: input.marketCode });
      return [];
    },
    async getBySlug(orgId, _slug, marketCode) {
      calls.push({ method: 'get', orgId, marketCode });
      return null;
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
});
