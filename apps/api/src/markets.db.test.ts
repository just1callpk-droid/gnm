import { beforeEach, describe, expect, it } from 'vitest';
import { AuditEvent, DeliveryPolicy, Geography } from '@gnm/db';
import type { Actor, Permission } from '@gnm/shared';
import { useTestDatabase } from '../test/db.js';
import { deliveryPolicyCreateSchema, deliveryPolicyUpdateSchema } from './app.js';
import { createMongoAdminMarketService } from './markets.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoAdminMarketService();
const noScope = { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: [] };
let ids: { ae: string; pk: string };

function actor(permissions: readonly Permission[], scope: Partial<Actor['scope']> = { all: true }): Actor {
  return { userId: 'staff_1', membershipId: 'm_1', permissions: [...permissions], scope: { ...noScope, ...scope } };
}

const zone = {
  name: 'Dubai', cityCodes: ['Dubai'], baseChargeMinor: 2_000, sameDaySurchargeMinor: 1_500, cutoffLocalHour: 16,
};

beforeEach(async () => {
  const [ae, pk] = await Geography.create([
    { orgId, kind: 'COUNTRY', code: 'AE', name: 'UAE', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
    { orgId, kind: 'COUNTRY', code: 'PK', name: 'Pakistan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true },
  ]);
  ids = { ae: ae!._id.toString(), pk: pk!._id.toString() };
});

describe('delivery policy schemas', () => {
  it('accepts slots and rejects inverted hours or duplicate slot codes', () => {
    const slot = { code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, surchargeMinor: 500, capacity: 20 };
    expect(deliveryPolicyCreateSchema.parse({
      name: 'UAE', countryCode: 'ae', currency: 'AED', timezoneOffsetMinutes: 240, maxAdvanceDays: 14,
      zones: [{ ...zone, slots: [slot] }],
    }).zones[0]?.slots).toEqual([slot]);
    expect(() => deliveryPolicyUpdateSchema.parse({ zones: [{ ...zone, slots: [{ ...slot, startHour: 22, endHour: 18 }] }] })).toThrow();
    expect(() => deliveryPolicyUpdateSchema.parse({ zones: [{ ...zone, slots: [slot, slot] }] })).toThrow();
    expect(() => deliveryPolicyUpdateSchema.parse({})).toThrow();
  });
});

describe('delivery policy admin', () => {
  it('creates a policy with slots and an advance window, then updates it with an audit entry', async () => {
    const { id } = await service.createDeliveryPolicy(orgId, actor(['delivery.manage']), {
      name: 'UAE', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, maxAdvanceDays: 7,
      zones: [{ ...zone, slots: [{ code: 'AM', label: 'Morning', startHour: 9, endHour: 13, surchargeMinor: 0 }] }],
    });
    expect((await DeliveryPolicy.findOne({ orgId, _id: id }).lean())).toMatchObject({ maxAdvanceDays: 7, zones: [{ slots: [{ code: 'AM' }] }] });

    await service.updateDeliveryPolicy(orgId, actor(['delivery.manage']), id, {
      maxAdvanceDays: 3,
      active: false,
      zones: [{ ...zone, slots: [{ code: 'PM', label: 'Evening', startHour: 18, endHour: 22, surchargeMinor: 500, capacity: 5 }] }],
    });
    const stored = await DeliveryPolicy.findOne({ orgId, _id: id }).lean();
    expect(stored).toMatchObject({ maxAdvanceDays: 3, active: false, name: 'UAE', zones: [{ slots: [{ code: 'PM', capacity: 5 }] }] });
    expect(await AuditEvent.countDocuments({ orgId, action: 'delivery.policy.updated', resourceId: id })).toBe(1);
  });

  it("returns 404 for another organization's policy", async () => {
    const other = await DeliveryPolicy.create({ orgId: 'org_b', name: 'B', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, zones: [zone] });
    await expect(service.updateDeliveryPolicy(orgId, actor(['delivery.manage']), other._id.toString(), { active: false }))
      .rejects.toMatchObject({ status: 404 });
    expect((await DeliveryPolicy.findOne({ orgId: 'org_b', _id: other._id }).lean())?.active).toBe(true);
  });

  it('requires delivery.manage and the policy country in scope', async () => {
    const policy = await DeliveryPolicy.create({ orgId, name: 'UAE', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, zones: [zone] });
    const id = policy._id.toString();
    await expect(service.updateDeliveryPolicy(orgId, actor(['orders.view']), id, { active: false })).rejects.toMatchObject({ status: 403 });
    await expect(service.updateDeliveryPolicy(orgId, actor(['delivery.manage'], { countryIds: [ids.pk] }), id, { active: false }))
      .rejects.toMatchObject({ status: 403 });
    await expect(service.updateDeliveryPolicy(orgId, actor(['delivery.manage'], { countryIds: [ids.ae] }), id, { active: false }))
      .resolves.toEqual({ id });
  });
});
