import { Geography, InventoryLocation, Store } from '@gnm/db';

/**
 * Creates the Multan fulfilment centre (and the PK/AE countries and Multan city it needs) if missing.
 * It ships every online order, Pakistan and UAE, until a country gets a fulfilment location of its own.
 * Insert-only: rows that already exist are left exactly as they are. Returns the location id.
 */
export async function ensureMultanFulfilment(orgId: string): Promise<string> {
  async function geography(input: {
    kind: 'COUNTRY' | 'CITY'; code: string; name: string; locale: string; currency: string;
    timezoneOffsetMinutes: number; parentId?: string;
  }): Promise<string> {
    const { kind, code, ...rest } = input;
    const row = await Geography.findOneAndUpdate(
      { orgId, kind, code },
      { $setOnInsert: { ...rest, active: true } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return row!._id.toString();
  }
  await geography({ kind: 'COUNTRY', code: 'AE', name: 'United Arab Emirates', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240 });
  const pakistanId = await geography({ kind: 'COUNTRY', code: 'PK', name: 'Pakistan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300 });
  const multanId = await geography({
    kind: 'CITY', code: 'MUX', name: 'Multan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, parentId: pakistanId,
  });
  const store = await Store.findOneAndUpdate(
    { orgId, slug: 'multan' },
    {
      $setOnInsert: {
        countryId: pakistanId, cityId: multanId, name: 'giftsnmoments Multan', timezone: 'Asia/Karachi', currency: 'PKR', active: true,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  const location = await InventoryLocation.findOneAndUpdate(
    { orgId, code: 'MUX-FC' },
    {
      $setOnInsert: {
        storeId: store!._id.toString(), countryId: pakistanId, cityId: multanId,
        name: 'Multan fulfilment centre', fulfilsOnlineOrders: true, active: true,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  return location!._id.toString();
}
