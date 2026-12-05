import { describe, expect, it } from 'vitest';
import { Geography, InventoryLocation, Store } from '@gnm/db';
import { useTestDatabase } from '../test/db.js';
import { ensureMultanFulfilment } from './fulfilment.js';

useTestDatabase();

describe('Multan fulfilment seed', () => {
  it('creates one Multan fulfilment location, is idempotent and never changes existing rows', async () => {
    await Geography.create({ orgId: 'org_a', kind: 'COUNTRY', code: 'PK', name: 'Pakistan (edited)', locale: 'ur-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true });
    const first = await ensureMultanFulfilment('org_a');
    const second = await ensureMultanFulfilment('org_a');
    expect(second).toBe(first);
    const location = await InventoryLocation.findOne({ orgId: 'org_a', _id: first }).lean();
    expect(location).toMatchObject({ name: 'Multan fulfilment centre', fulfilsOnlineOrders: true, active: true });
    expect(await InventoryLocation.countDocuments({ orgId: 'org_a' })).toBe(1);
    expect(await Store.countDocuments({ orgId: 'org_a' })).toBe(1);
    expect((await Geography.findOne({ orgId: 'org_a', kind: 'COUNTRY', code: 'PK' }).lean())?.name).toBe('Pakistan (edited)');
    const city = await Geography.findOne({ orgId: 'org_a', kind: 'CITY', code: 'MUX' }).lean();
    expect(city?._id.toString()).toBe(location?.cityId);
    expect(await InventoryLocation.countDocuments({ orgId: 'org_b' })).toBe(0);
  });
});
