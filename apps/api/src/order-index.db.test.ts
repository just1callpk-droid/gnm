import { beforeEach, describe, expect, it } from 'vitest';
import { Geography, InventoryLocation, Order, Store } from '@gnm/db';
import type { Actor, Permission } from '@gnm/shared';
import { useTestDatabase } from '../test/db.js';
import { createMongoOrderIndexService } from './order-index.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoOrderIndexService();
const noScope = { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: [] };
let locations: { dubai: string; multan: string };

function actor(permissions: readonly Permission[] = ['orders.view'], scope: Partial<Actor['scope']> = { all: true }): Actor {
  return { userId: 'staff_1', membershipId: 'm_1', permissions: [...permissions], scope: { ...noScope, ...scope } };
}

let sequence = 0;
function order(org: string, status: string, overrides: Record<string, unknown> = {}) {
  sequence += 1;
  return {
    orgId: org, number: `GNM-${sequence}`, cartId: `cart_${org}_${sequence}`, fulfillmentLocationId: locations.dubai, status, currency: 'AED',
    lines: [{ productId: 'p1', variantSku: 'A', title: 'Roses', quantity: 2, unitPriceMinor: 5_000, totalMinor: 10_000 }],
    totals: { subtotalMinor: 10_000, discountMinor: 0, deliveryMinor: 0, taxMinor: 0, totalMinor: 10_000 },
    customer: { email: `c${sequence}@example.com`, name: `Customer ${sequence}`, phone: '+971500000000' },
    shippingAddress: { country: 'AE', city: 'Dubai', line1: 'Villa 1' },
    payment: { provider: 'cod', status: 'COD_PENDING' },
    statusHistory: [],
    ...overrides,
  };
}

beforeEach(async () => {
  sequence = 0;
  const ae = await Geography.create({ orgId, kind: 'COUNTRY', code: 'AE', name: 'UAE', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true });
  const pk = await Geography.create({ orgId, kind: 'COUNTRY', code: 'PK', name: 'Pakistan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true });
  const [dxb, mux] = await Geography.create([
    { orgId, kind: 'CITY', parentId: ae._id.toString(), code: 'DXB', name: 'Dubai', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
    { orgId, kind: 'CITY', parentId: pk._id.toString(), code: 'MUX', name: 'Multan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true },
  ]);
  const [dubaiStore, multanStore] = await Store.create([
    { orgId, countryId: ae._id.toString(), cityId: dxb!._id.toString(), name: 'Dubai', slug: 'dubai', timezone: 'Asia/Dubai', currency: 'AED', active: true },
    { orgId, countryId: pk._id.toString(), cityId: mux!._id.toString(), name: 'Multan', slug: 'multan', timezone: 'Asia/Karachi', currency: 'PKR', active: true },
  ]);
  const [dubai, multan] = await InventoryLocation.create([
    { orgId, storeId: dubaiStore!._id.toString(), countryId: ae._id.toString(), cityId: dxb!._id.toString(), name: 'DXB', code: 'DXB-1', fulfilsOnlineOrders: true, active: true },
    { orgId, storeId: multanStore!._id.toString(), countryId: pk._id.toString(), cityId: mux!._id.toString(), name: 'MUX', code: 'MUX-1', fulfilsOnlineOrders: true, active: true },
  ]);
  locations = { dubai: dubai!._id.toString(), multan: multan!._id.toString() };

  await Order.create([
    order(orgId, 'CONFIRMED', { createdAt: new Date('2026-12-01T10:00:00Z'), delivery: { date: '2026-12-05', slotCode: 'PM', sameDay: false, policyId: 'p', zoneName: 'z' } }),
    order(orgId, 'PREPARING', { createdAt: new Date('2026-12-02T10:00:00Z'), totals: { subtotalMinor: 50_000, discountMinor: 0, deliveryMinor: 0, taxMinor: 0, totalMinor: 50_000 } }),
    order(orgId, 'PENDING_PAYMENT', { createdAt: new Date('2026-12-03T10:00:00Z'), payment: { provider: 'safepay', status: 'SESSION_CREATED' } }),
    order(orgId, 'DISPATCHED', { createdAt: new Date('2026-12-03T12:00:00Z'), fulfillmentLocationId: locations.multan }),
    order(orgId, 'DELIVERED', { createdAt: new Date('2026-12-04T10:00:00Z'), attention: 'INVENTORY_SHORTFALL' }),
    order(orgId, 'CANCELLED', { createdAt: new Date('2026-12-04T11:00:00Z') }),
    order('org_b', 'CONFIRMED', { customer: { email: 'b@example.com', name: 'Org B shopper', phone: '1' } }),
  ]);
});

describe('admin order index', () => {
  it('returns newest first with tab counts, item counts and delivery details', async () => {
    const result = await service.search(orgId, actor(), { pageSize: 2 });
    expect(result.total).toBe(6);
    expect(result.items.map((row) => row.number)).toEqual(['GNM-6', 'GNM-5']);
    expect(result.counts).toEqual({
      all: 6, unfulfilled: 2, unpaid: 1, in_transit: 1, delivered: 1, returns: 0, cancelled: 1, attention: 1,
    });
    const page3 = await service.search(orgId, actor(), { pageSize: 2, page: 3 });
    expect(page3.items[1]).toMatchObject({
      number: 'GNM-1', itemCount: 2, city: 'Dubai', customerEmail: 'c1@example.com',
      delivery: { date: '2026-12-05', slotCode: 'PM', sameDay: false },
    });
  });

  it('filters by tab, payment method, search, dates and delivery date, and sorts by total', async () => {
    const numbers = async (input: Parameters<typeof service.search>[2]) =>
      (await service.search(orgId, actor(), input)).items.map((row) => row.number);
    expect(await numbers({ view: 'unfulfilled' })).toEqual(['GNM-2', 'GNM-1']);
    expect(await numbers({ view: 'attention' })).toEqual(['GNM-5']);
    expect(await numbers({ provider: 'safepay' })).toEqual(['GNM-3']);
    expect(await numbers({ q: 'customer 4' })).toEqual(['GNM-4']);
    expect(await numbers({ q: 'gnm-2' })).toEqual(['GNM-2']);
    expect(await numbers({ from: '2026-12-03', to: '2026-12-03' })).toEqual(['GNM-4', 'GNM-3']);
    expect(await numbers({ deliveryDate: '2026-12-05' })).toEqual(['GNM-1']);
    expect((await numbers({ sort: 'total-desc' }))[0]).toBe('GNM-2');
  });

  it("never shows another organization's orders", async () => {
    const result = await service.search(orgId, actor(), { q: 'Org B' });
    expect(result.total).toBe(0);
  });

  it('limits location-scoped staff to orders from their locations, including counts', async () => {
    const result = await service.search(orgId, actor(['orders.view'], { locationIds: [locations.multan] }), {});
    expect(result.items.map((row) => row.number)).toEqual(['GNM-4']);
    expect(result.counts.all).toBe(1);
    expect(result.counts.in_transit).toBe(1);
  });

  it('requires orders.view', async () => {
    await expect(service.search(orgId, actor(['catalog.view']), {})).rejects.toMatchObject({ status: 403 });
  });
});
