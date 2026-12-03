import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type AdminCustomerService, type CatalogService } from './app.js';

const support: Actor = {
  userId: 'support_1', membershipId: 'membership_1',
  permissions: ['customers.view', 'customers.manage'],
  scope: { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: ['location_1'] },
};
const catalog: CatalogService = {
  async list() { return []; }, async get() { return null; },
  async create() { throw new Error('not used'); }, async update() { throw new Error('not used'); },
};

describe('admin customer routes', () => {
  it('passes authenticated tenant and staff scope to customer operations', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const customers: AdminCustomerService = {
      async list(orgId, actor, input) {
        calls.push({ method: 'list', orgId, actor, input });
        return [];
      },
      async update(orgId, actor, input) {
        calls.push({ method: 'update', orgId, actor, input });
        return { id: input.customerId, email: 'customer@example.test', name: input.name ?? 'Customer', status: input.status ?? 'ACTIVE', marketingConsent: input.marketingConsent ?? false, orderCount: 1 };
      },
    };
    const app = await buildApp({
      catalog,
      customers,
      resolveSession: async () => ({ orgId: 'org_a', actor: support }),
    });
    const list = await app.inject({ method: 'GET', url: '/api/v1/admin/customers?q=test&orgId=org_b', headers: { authorization: 'Bearer support' } });
    expect(list.statusCode).toBe(200);
    const update = await app.inject({ method: 'PATCH', url: '/api/v1/admin/customers/customer_1', headers: { authorization: 'Bearer support' }, payload: { status: 'DISABLED', orgId: 'org_b' } });
    expect(update.statusCode).toBe(200);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: 'list', orgId: 'org_a' }),
      expect.objectContaining({ method: 'update', orgId: 'org_a', input: expect.objectContaining({ customerId: 'customer_1' }) }),
    ]));
    await app.close();
  });
});
