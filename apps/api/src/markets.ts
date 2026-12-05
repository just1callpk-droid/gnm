import {
  AuditEvent,
  DeliveryPolicy,
  Geography,
  InventoryLocation,
  Store,
  TaxRule,
  type StoredDeliveryPolicy,
} from '@gnm/db';
import { isValidObjectId } from 'mongoose';
import { AppError, requirePermission, type Actor } from '@gnm/shared';
import type { AdminMarketService, DeliveryPolicyCreateInput } from './app.js';

type ZoneInput = DeliveryPolicyCreateInput['zones'][number];

/** Drops absent optional fields so stored zones match the model under exactOptionalPropertyTypes. */
function storedZones(zones: readonly ZoneInput[]): StoredDeliveryPolicy['zones'] {
  return zones.map(({ freeDeliveryAboveMinor, slots, ...zone }) => ({
    ...zone,
    ...(freeDeliveryAboveMinor !== undefined ? { freeDeliveryAboveMinor } : {}),
    slots: slots.map(({ capacity, ...slot }) => ({ ...slot, ...(capacity !== undefined ? { capacity } : {}) })),
  }));
}

function scopedStoreFilter(actor: Actor): Record<string, unknown> {
  if (actor.scope.all) return {};
  const branches: Array<Record<string, unknown>> = [];
  if (actor.scope.storeIds.length) branches.push({ _id: { $in: actor.scope.storeIds } });
  if (actor.scope.cityIds.length) branches.push({ cityId: { $in: actor.scope.cityIds } });
  if (actor.scope.countryIds.length) branches.push({ countryId: { $in: actor.scope.countryIds } });
  return branches.length ? { $or: branches } : { _id: { $in: [] } };
}

function scopedLocationFilter(actor: Actor): Record<string, unknown> {
  if (actor.scope.all) return {};
  const branches: Array<Record<string, unknown>> = [];
  if (actor.scope.locationIds.length) branches.push({ _id: { $in: actor.scope.locationIds } });
  if (actor.scope.storeIds.length) branches.push({ storeId: { $in: actor.scope.storeIds } });
  if (actor.scope.cityIds.length) branches.push({ cityId: { $in: actor.scope.cityIds } });
  if (actor.scope.countryIds.length) branches.push({ countryId: { $in: actor.scope.countryIds } });
  return branches.length ? { $or: branches } : { _id: { $in: [] } };
}

function assertCountryCityScope(actor: Actor, countryId: string, cityId?: string): void {
  if (actor.scope.all) return;
  if (!actor.scope.countryIds.includes(countryId) && !(cityId && actor.scope.cityIds.includes(cityId))) {
    throw new AppError('FORBIDDEN', 403, 'Market record is outside your assigned scope');
  }
}

async function audit(orgId: string, actor: Actor, action: string, type: string, id: string): Promise<void> {
  await AuditEvent.create({ orgId, actorUserId: actor.userId, action, resourceType: type, resourceId: id });
}

export function createMongoAdminMarketService(): AdminMarketService {
  return {
    async snapshot(orgId, actor) {
      const geoIds = actor.scope.all
        ? null
        : [...actor.scope.countryIds, ...actor.scope.cityIds];
      const [geographies, stores, locations] = await Promise.all([
        Geography.find({ orgId, ...(geoIds ? { _id: { $in: geoIds } } : {}) }).sort({ kind: 1, name: 1 }).lean(),
        Store.find({ orgId, ...scopedStoreFilter(actor) }).sort({ name: 1 }).lean(),
        InventoryLocation.find({ orgId, ...scopedLocationFilter(actor) }).sort({ name: 1 }).lean(),
      ]);
      const countryCodes = geographies.filter((row) => row.kind === 'COUNTRY').map((row) => row.code);
      const countryFilter = actor.scope.all ? {} : { countryCode: { $in: countryCodes } };
      const [deliveryPolicies, taxRules] = await Promise.all([
        DeliveryPolicy.find({ orgId, ...countryFilter }).sort({ countryCode: 1, name: 1 }).lean(),
        TaxRule.find({ orgId, ...countryFilter }).sort({ countryCode: 1 }).lean(),
      ]);
      return {
        geographies: geographies.map((row) => ({
          id: row._id.toString(), kind: row.kind, ...(row.parentId ? { parentId: row.parentId } : {}),
          code: row.code, name: row.name, locale: row.locale, currency: row.currency, active: row.active,
        })),
        stores: stores.map((row) => ({ id: row._id.toString(), countryId: row.countryId, cityId: row.cityId, name: row.name, slug: row.slug, timezone: row.timezone, currency: row.currency, active: row.active })),
        locations: locations.map((row) => ({ id: row._id.toString(), storeId: row.storeId, countryId: row.countryId, cityId: row.cityId, name: row.name, code: row.code, fulfilsOnlineOrders: row.fulfilsOnlineOrders, active: row.active })),
        deliveryPolicies: deliveryPolicies.map((row) => ({ id: row._id.toString(), name: row.name, countryCode: row.countryCode, currency: row.currency, active: row.active, zones: row.zones })),
        taxRules: taxRules.map((row) => ({ id: row._id.toString(), countryCode: row.countryCode, rateBasisPoints: row.rateBasisPoints, active: row.active })),
      };
    },

    async createGeography(orgId, actor, input) {
      requirePermission(actor, 'markets.manage');
      if (!actor.scope.all) {
        if (input.kind !== 'CITY' || !input.parentId || !actor.scope.countryIds.includes(input.parentId)) {
          throw new AppError('FORBIDDEN', 403, 'Only head office can create markets or countries');
        }
      }
      const geography = await Geography.create({ orgId, ...input, active: true });
      await audit(orgId, actor, 'market.geography.created', 'geography', geography._id.toString());
      return { id: geography._id.toString() };
    },

    async createStore(orgId, actor, input) {
      requirePermission(actor, 'stores.manage');
      assertCountryCityScope(actor, input.countryId, input.cityId);
      const [country, city] = await Promise.all([
        Geography.findOne({ orgId, _id: input.countryId, kind: 'COUNTRY', active: true }).lean(),
        Geography.findOne({ orgId, _id: input.cityId, kind: 'CITY', parentId: input.countryId, active: true }).lean(),
      ]);
      if (!country || !city) throw new AppError('INVALID_GEOGRAPHY', 400, 'Country and city hierarchy is invalid');
      const store = await Store.create({ orgId, ...input, active: true });
      await audit(orgId, actor, 'market.store.created', 'store', store._id.toString());
      return { id: store._id.toString() };
    },

    async createLocation(orgId, actor, input) {
      requirePermission(actor, 'stores.manage');
      assertCountryCityScope(actor, input.countryId, input.cityId);
      const store = await Store.findOne({ orgId, _id: input.storeId, countryId: input.countryId, cityId: input.cityId, active: true }).lean();
      if (!store) throw new AppError('INVALID_STORE', 400, 'Store is outside the selected geography');
      const location = await InventoryLocation.create({ orgId, ...input, active: true });
      await audit(orgId, actor, 'market.location.created', 'inventory_location', location._id.toString());
      return { id: location._id.toString() };
    },

    async createDeliveryPolicy(orgId, actor, input) {
      requirePermission(actor, 'delivery.manage');
      const country = await Geography.findOne({ orgId, kind: 'COUNTRY', code: input.countryCode, active: true }).lean();
      if (!country) throw new AppError('INVALID_COUNTRY', 400, 'Country is not configured');
      assertCountryCityScope(actor, country._id.toString());
      const policy = await DeliveryPolicy.create({ orgId, ...input, zones: storedZones(input.zones), active: true });
      await audit(orgId, actor, 'delivery.policy.created', 'delivery_policy', policy._id.toString());
      return { id: policy._id.toString() };
    },

    async updateDeliveryPolicy(orgId, actor, id, input) {
      requirePermission(actor, 'delivery.manage');
      if (!isValidObjectId(id)) throw new AppError('NOT_FOUND', 404, 'Delivery policy not found');
      const policy = await DeliveryPolicy.findOne({ orgId, _id: id }).select('countryCode').lean();
      if (!policy) throw new AppError('NOT_FOUND', 404, 'Delivery policy not found');
      const country = await Geography.findOne({ orgId, kind: 'COUNTRY', code: policy.countryCode }).select('_id').lean();
      if (!country) throw new AppError('INVALID_COUNTRY', 400, 'Country is not configured');
      assertCountryCityScope(actor, country._id.toString());
      const { zones, ...rest } = input;
      const set: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));
      if (zones) set.zones = storedZones(zones);
      await DeliveryPolicy.updateOne({ orgId, _id: id }, { $set: set }, { runValidators: true });
      await audit(orgId, actor, 'delivery.policy.updated', 'delivery_policy', id);
      return { id };
    },

    async upsertTaxRule(orgId, actor, input) {
      requirePermission(actor, 'markets.manage');
      const country = await Geography.findOne({ orgId, kind: 'COUNTRY', code: input.countryCode }).lean();
      if (!country) throw new AppError('INVALID_COUNTRY', 400, 'Country is not configured');
      assertCountryCityScope(actor, country._id.toString());
      const rule = await TaxRule.findOneAndUpdate(
        { orgId, countryCode: input.countryCode },
        { $set: { rateBasisPoints: input.rateBasisPoints, active: input.active } },
        { new: true, upsert: true, runValidators: true },
      ).lean();
      await audit(orgId, actor, 'tax.rule.upserted', 'tax_rule', rule._id.toString());
      return { id: rule._id.toString() };
    },
  };
}
