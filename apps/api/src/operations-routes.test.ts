import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type AdminOperationsService, type CatalogService } from './app.js';

const operator: Actor = {
  userId: 'operator_1', membershipId: 'membership_1',
  permissions: ['inventory.view', 'inventory.manage', 'orders.view', 'orders.manage', 'catalog.view'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};
const catalog: CatalogService = {
  async list() { return []; }, async get() { return null; },
  async create() { throw new Error('not used'); }, async update() { throw new Error('not used'); },
};

describe('operations routes', () => {
  it('derives the tenant and validates an atomic inventory transfer request', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const operations: AdminOperationsService = {
      async listOrders() { return []; },
      async transitionOrder() { throw new Error('not used'); },
      async getOrder() { throw new Error('not used'); },
      async listInventory() { return []; },
      async adjustInventory() { throw new Error('not used'); },
      async transferInventory(orgId, actor, input) {
        calls.push({ orgId, actor, input });
        return { from: { id: 'a', productId: input.productId, variantSku: input.variantSku, locationId: input.fromLocationId, onHand: 5, reserved: 0 }, to: { id: 'b', productId: input.productId, variantSku: input.variantSku, locationId: input.toLocationId, onHand: 5, reserved: 0 } };
      },
    };
    const app = await buildApp({ catalog, operations, resolveSession: async () => ({ orgId: 'org_a', actor: operator }) });
    const response = await app.inject({
      method: 'POST', url: '/api/v1/admin/inventory/transfers',
      headers: { authorization: 'Bearer operator' },
      payload: { productId: 'product_1', variantSku: 'SKU-1', fromLocationId: 'loc_a', toLocationId: 'loc_b', quantity: 5, orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(201);
    expect(calls[0]).toMatchObject({ orgId: 'org_a', input: { fromLocationId: 'loc_a', toLocationId: 'loc_b', quantity: 5 } });
    await app.close();
  });
});
