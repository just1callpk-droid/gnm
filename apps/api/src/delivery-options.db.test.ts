import { beforeEach, describe, expect, it } from 'vitest';
import { DeliveryPolicy, DeliverySlotBooking } from '@gnm/db';
import { useTestDatabase } from '../test/db.js';
import { createMongoDeliveryOptionsService } from './delivery-options.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoDeliveryOptionsService();
// 2026-12-04 09:30 in Dubai.
const now = new Date('2026-12-04T05:30:00.000Z');

let policyId: string;

beforeEach(async () => {
  const policy = await DeliveryPolicy.create({
    orgId, name: 'UAE', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, maxAdvanceDays: 30, active: true,
    zones: [{
      name: 'UAE cities', cityCodes: ['Dubai'], baseChargeMinor: 2_000, sameDaySurchargeMinor: 1_500, cutoffLocalHour: 16,
      freeDeliveryAboveMinor: 40_000,
      slots: [{ code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, surchargeMinor: 500, capacity: 2 }],
    }],
  });
  policyId = policy._id.toString();
  // Another organization's policy for the same country must never be used.
  await DeliveryPolicy.create({
    orgId: 'org_b', name: 'UAE', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true,
    zones: [{ name: 'B', cityCodes: ['Sharjah'], baseChargeMinor: 1, sameDaySurchargeMinor: 0, cutoffLocalHour: 23 }],
  });
});

describe('storefront delivery options', () => {
  it('lists dates and slots with charges and remaining capacity for the shopper city', async () => {
    await DeliverySlotBooking.create({ orgId, policyId, zoneName: 'UAE cities', date: '2026-12-04', slotCode: 'EVENING', booked: 2 });
    await DeliverySlotBooking.create({ orgId: 'org_b', policyId, zoneName: 'UAE cities', date: '2026-12-05', slotCode: 'EVENING', booked: 2 });
    const result = await service.options(orgId, { country: 'ae', city: ' dubai ', currency: 'AED', subtotalMinor: 10_000, days: 2 }, now);
    expect(result).toEqual({
      currency: 'AED',
      zoneName: 'UAE cities',
      days: [
        {
          date: '2026-12-04', sameDay: true, available: false, chargeMinor: 3_500,
          slots: [{ code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, chargeMinor: 4_000, available: false, remaining: 0 }],
        },
        {
          date: '2026-12-05', sameDay: false, available: true, chargeMinor: 2_000,
          slots: [{ code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, chargeMinor: 2_500, available: true, remaining: 2 }],
        },
      ],
    });
  });

  it('applies the free-delivery threshold to the given subtotal', async () => {
    const result = await service.options(orgId, { country: 'AE', city: 'Dubai', currency: 'AED', subtotalMinor: 40_000, days: 1 }, now);
    expect(result.days[0]?.slots[0]?.chargeMinor).toBe(0);
  });

  it("rejects cities outside every zone, including another organization's zone", async () => {
    await expect(service.options(orgId, { country: 'AE', city: 'Sharjah', currency: 'AED', subtotalMinor: 0, days: 3 }, now))
      .rejects.toMatchObject({ code: 'DELIVERY_UNAVAILABLE' });
  });

  it('rejects a currency the country is not sold in', async () => {
    await expect(service.options(orgId, { country: 'AE', city: 'Dubai', currency: 'PKR', subtotalMinor: 0, days: 3 }, now))
      .rejects.toMatchObject({ code: 'DELIVERY_UNAVAILABLE' });
  });
});
