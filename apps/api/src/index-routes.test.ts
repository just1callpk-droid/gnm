import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type CatalogService } from './app.js';
import type { AdminOrderIndexService } from './order-index.js';
import type { AdminProductIndexService } from './product-index.js';

const staff: Actor = {
  userId: 'user_1', membershipId: 'membership_1', permissions: ['catalog.view', 'orders.view'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};
const noAccess: Actor = { ...staff, userId: 'user_2', permissions: [] };

const unusedCatalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

async function appWith(calls: Array<{ kind: string; orgId: string; input: unknown }>) {
  const productIndex: AdminProductIndexService = {
    async search(orgId, _actor, input) {
      calls.push({ kind: 'products', orgId, input });
      return { items: [], total: 0, page: 1, pageSize: 50, counts: { all: 0, ACTIVE: 0, DRAFT: 0, ARCHIVED: 0 }, facets: { productTypes: [], vendors: [], tags: [] } };
    },
  };
  const orderIndex: AdminOrderIndexService = {
    async search(orgId, _actor, input) {
      calls.push({ kind: 'orders', orgId, input });
      return { items: [], total: 0, page: 1, pageSize: 50, counts: { all: 0, unfulfilled: 0, unpaid: 0, in_transit: 0, delivered: 0, returns: 0, cancelled: 0, attention: 0 } };
    },
  };
  return buildApp({
    catalog: unusedCatalog,
    productIndex,
    orderIndex,
    resolveSession: async (token) => {
      if (token === 'staff') return { orgId: 'org_a', actor: staff };
      if (token === 'none') return { orgId: 'org_a', actor: noAccess };
      return null;
    },
  });
}

describe('admin index routes', () => {
  it('searches products and orders for the session organization with validated filters', async () => {
    const calls: Array<{ kind: string; orgId: string; input: unknown }> = [];
    const app = await appWith(calls);
    const products = await app.inject({
      method: 'GET', url: '/api/v1/admin/products/search?q=rose&status=ACTIVE&page=2&orgId=org_b',
      headers: { authorization: 'Bearer staff' },
    });
    expect(products.statusCode).toBe(200);
    const orders = await app.inject({
      method: 'GET', url: '/api/v1/admin/orders/search?view=unfulfilled&deliveryDate=2026-12-05',
      headers: { authorization: 'Bearer staff' },
    });
    expect(orders.statusCode).toBe(200);
    expect(calls).toEqual([
      { kind: 'products', orgId: 'org_a', input: expect.objectContaining({ q: 'rose', status: 'ACTIVE', page: 2 }) },
      { kind: 'orders', orgId: 'org_a', input: expect.objectContaining({ view: 'unfulfilled', deliveryDate: '2026-12-05' }) },
    ]);
    expect(calls[0]!.input).not.toHaveProperty('orgId');

    const invalid = await app.inject({ method: 'GET', url: '/api/v1/admin/orders/search?from=05-12-2026', headers: { authorization: 'Bearer staff' } });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });

  it('requires a session and the view permissions', async () => {
    const calls: Array<{ kind: string; orgId: string; input: unknown }> = [];
    const app = await appWith(calls);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/products/search' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/products/search', headers: { authorization: 'Bearer none' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/orders/search', headers: { authorization: 'Bearer none' } })).statusCode).toBe(403);
    expect(calls).toEqual([]);
    await app.close();
  });
});
