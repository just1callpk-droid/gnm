import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type CatalogService } from './app.js';
import type { AdminPricingService, PricingMarketView } from './pricing.js';

const pricingAdmin: Actor = {
  userId: 'user_1',
  membershipId: 'membership_1',
  permissions: ['pricing.manage'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};
const catalogOnly: Actor = { ...pricingAdmin, userId: 'user_2', permissions: ['catalog.view'] };

const unusedCatalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

const pk: PricingMarketView = {
  code: 'PK', name: 'Pakistan', currency: 'PKR', baseCurrency: 'AED', base: false, active: true,
  rateMode: 'AUTO', rate: '75.812345', rateSource: 'open.er-api.com', rateUpdatedAt: null,
  markupBasisPoints: 0, roundToMinor: 1000, platformFeeMinor: 0,
};

function fakePricing(calls: Array<{ method: string; orgId: string; code?: string; input?: unknown }>): AdminPricingService {
  return {
    async list(orgId) {
      calls.push({ method: 'list', orgId });
      return [pk];
    },
    async update(orgId, _actor, code, input) {
      calls.push({ method: 'update', orgId, code, input });
      return pk;
    },
  };
}

async function appWith(calls: Array<{ method: string; orgId: string; code?: string; input?: unknown }>) {
  return buildApp({
    catalog: unusedCatalog,
    pricing: fakePricing(calls),
    resolveSession: async (token) => {
      if (token === 'pricing') return { orgId: 'org_a', actor: pricingAdmin };
      if (token === 'catalog') return { orgId: 'org_a', actor: catalogOnly };
      return null;
    },
  });
}

describe('admin pricing routes', () => {
  it('lists markets for the session organization only', async () => {
    const calls: Array<{ method: string; orgId: string }> = [];
    const app = await appWith(calls);
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/pricing/markets?orgId=org_b',
      headers: { authorization: 'Bearer pricing' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual([pk]);
    expect(calls).toEqual([{ method: 'list', orgId: 'org_a' }]);
    await app.close();
  });

  it('requires pricing.manage to change a market', async () => {
    const calls: Array<{ method: string; orgId: string }> = [];
    const app = await appWith(calls);
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/pricing/markets/PK',
      headers: { authorization: 'Bearer catalog' },
      payload: { markupBasisPoints: 1500 },
    });
    expect(response.statusCode).toBe(403);
    expect(calls).toEqual([]);
    await app.close();
  });

  it('validates the market code and body before the service call', async () => {
    const calls: Array<{ method: string; orgId: string }> = [];
    const app = await appWith(calls);
    const badCode = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/pricing/markets/pakistan',
      headers: { authorization: 'Bearer pricing' },
      payload: { markupBasisPoints: 1500 },
    });
    const badRate = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/pricing/markets/PK',
      headers: { authorization: 'Bearer pricing' },
      payload: { rateMode: 'MANUAL', manualRate: '-5' },
    });
    expect(badCode.statusCode).toBe(400);
    expect(badRate.statusCode).toBe(400);
    expect(calls).toEqual([]);
    await app.close();
  });

  it('passes a valid update through', async () => {
    const calls: Array<{ method: string; orgId: string; code?: string; input?: unknown }> = [];
    const app = await appWith(calls);
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/pricing/markets/PK',
      headers: { authorization: 'Bearer pricing' },
      payload: { rateMode: 'MANUAL', manualRate: '76.5', markupBasisPoints: 1000, orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(200);
    expect(calls).toEqual([
      { method: 'update', orgId: 'org_a', code: 'PK', input: { rateMode: 'MANUAL', manualRate: '76.5', markupBasisPoints: 1000 } },
    ]);
    await app.close();
  });
});
