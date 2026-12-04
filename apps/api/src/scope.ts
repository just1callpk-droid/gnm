import { Geography, InventoryLocation, Store } from '@gnm/db';
import { AppError, type Actor } from '@gnm/shared';

export interface StaffScope {
  all: boolean;
  countryIds: string[];
  cityIds: string[];
  storeIds: string[];
  locationIds: string[];
}

/** Everything a scope reaches once the hierarchy country → city → store → location is expanded. */
export interface ScopeCoverage {
  countryIds: Set<string>;
  cityIds: Set<string>;
  storeIds: Set<string>;
  locationIds: Set<string>;
}

const objectId = /^[a-f0-9]{24}$/i;

function ids(values: readonly string[]): string[] {
  return values.filter((value) => objectId.test(value));
}

/** Expands a scope to every geography, store and location below it. Returns null for an unrestricted scope. */
export async function scopeCoverage(orgId: string, scope: StaffScope): Promise<ScopeCoverage | null> {
  if (scope.all) return null;
  const countryIds = new Set(scope.countryIds);
  const cities = countryIds.size
    ? await Geography.find({ orgId, kind: 'CITY', parentId: { $in: [...countryIds] } }).select('_id').lean()
    : [];
  const cityIds = new Set([...scope.cityIds, ...cities.map((city) => city._id.toString())]);

  const storeBranches: Array<Record<string, unknown>> = [];
  if (countryIds.size) storeBranches.push({ countryId: { $in: [...countryIds] } });
  if (cityIds.size) storeBranches.push({ cityId: { $in: [...cityIds] } });
  const locationBranches = [...storeBranches];
  const [stores, directStoreLocations] = await Promise.all([
    storeBranches.length ? Store.find({ orgId, $or: storeBranches }).select('_id').lean() : [],
    scope.storeIds.length
      ? InventoryLocation.find({ orgId, storeId: { $in: scope.storeIds } }).select('_id').lean()
      : [],
  ]);
  const storeIds = new Set([...scope.storeIds, ...stores.map((store) => store._id.toString())]);
  if (stores.length) locationBranches.push({ storeId: { $in: stores.map((store) => store._id.toString()) } });
  const locations = locationBranches.length
    ? await InventoryLocation.find({ orgId, $or: locationBranches }).select('_id').lean()
    : [];
  const locationIds = new Set([
    ...scope.locationIds,
    ...directStoreLocations.map((location) => location._id.toString()),
    ...locations.map((location) => location._id.toString()),
  ]);
  return { countryIds, cityIds, storeIds, locationIds };
}

/** Fulfillment locations an actor may operate on, or null when unrestricted. */
export async function accessibleLocationIds(orgId: string, actor: Actor): Promise<string[] | null> {
  const coverage = await scopeCoverage(orgId, actor.scope);
  return coverage ? [...coverage.locationIds] : null;
}

/** Rejects scope ids that do not exist in this organization (or are the wrong kind). */
export async function assertScopeExists(orgId: string, scope: StaffScope): Promise<void> {
  if (scope.all) return;
  const unknown = () => new AppError('INVALID_SCOPE', 400, 'Staff scope refers to an unknown country, city, store or location');
  const all = [...scope.countryIds, ...scope.cityIds, ...scope.storeIds, ...scope.locationIds];
  if (ids(all).length !== all.length) throw unknown();
  const [countries, cities, stores, locations] = await Promise.all([
    scope.countryIds.length ? Geography.countDocuments({ orgId, kind: 'COUNTRY', _id: { $in: scope.countryIds } }) : 0,
    scope.cityIds.length ? Geography.countDocuments({ orgId, kind: 'CITY', _id: { $in: scope.cityIds } }) : 0,
    scope.storeIds.length ? Store.countDocuments({ orgId, _id: { $in: scope.storeIds } }) : 0,
    scope.locationIds.length ? InventoryLocation.countDocuments({ orgId, _id: { $in: scope.locationIds } }) : 0,
  ]);
  if (
    countries !== new Set(scope.countryIds).size ||
    cities !== new Set(scope.cityIds).size ||
    stores !== new Set(scope.storeIds).size ||
    locations !== new Set(scope.locationIds).size
  ) {
    throw unknown();
  }
}

/** True when every part of `scope` is inside `coverage` (null coverage = unrestricted). */
export function coveredBy(coverage: ScopeCoverage | null, scope: StaffScope): boolean {
  if (!coverage) return true;
  if (scope.all) return false;
  return (
    scope.countryIds.every((id) => coverage.countryIds.has(id)) &&
    scope.cityIds.every((id) => coverage.cityIds.has(id)) &&
    scope.storeIds.every((id) => coverage.storeIds.has(id)) &&
    scope.locationIds.every((id) => coverage.locationIds.has(id))
  );
}

/** True when every part of `scope` sits inside what the actor's own scope covers. */
export async function scopeWithin(orgId: string, actor: Actor, scope: StaffScope): Promise<boolean> {
  return coveredBy(await scopeCoverage(orgId, actor.scope), scope);
}

export async function assertScopeWithin(orgId: string, actor: Actor, scope: StaffScope): Promise<void> {
  if (!(await scopeWithin(orgId, actor, scope))) {
    throw new AppError('FORBIDDEN', 403, 'Staff scope must stay within your assigned scope');
  }
}
