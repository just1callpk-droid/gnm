import { describe, expect, it } from 'vitest';
import { PricingMarket } from '@gnm/db';
import type { Actor } from '@gnm/shared';
import { useTestDatabase } from '../test/db.js';
import { createMongoAdminPricingService } from './pricing.js';

useTestDatabase();

const admin: Actor = {
  userId: 'user_1',
  membershipId: 'membership_1',
  permissions: ['pricing.manage'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};
const service = createMongoAdminPricingService();

describe('market platform fee', () => {
  it('sets the platform fee on the base market without touching its rate, in this org only', async () => {
    await PricingMarket.create([
      { orgId: 'org_a', code: 'AE', name: 'UAE', currency: 'AED', baseCurrency: 'AED', base: true, rateMode: 'MANUAL', rateMicros: null },
      { orgId: 'org_b', code: 'AE', name: 'UAE', currency: 'AED', baseCurrency: 'AED', base: true, rateMode: 'MANUAL', rateMicros: null },
    ]);
    const updated = await service.update('org_a', admin, 'AE', { platformFeeMinor: 900 });
    expect(updated.platformFeeMinor).toBe(900);
    expect((await PricingMarket.findOne({ orgId: 'org_b', code: 'AE' }).lean())?.platformFeeMinor).toBe(0);
  });
});
