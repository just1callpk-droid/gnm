import { beforeEach, describe, expect, it } from 'vitest';
import { Geography, InventoryLocation, Membership, Role, StaffUser, Store } from '@gnm/db';
import { defaultRoles, permissionKeys, type Actor, type Permission } from '@gnm/shared';
import { useTestDatabase } from '../test/db.js';
import { createMongoAdminIdentityService, DisabledStaffInvitationNotifier } from './admin-identity.js';

useTestDatabase();

const orgId = 'org_a';
const service = createMongoAdminIdentityService(new DisabledStaffInvitationNotifier());
const noScope = { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: [] };

let ids: {
  pk: string; ae: string; karachi: string; dubai: string; karachiStore: string; karachiLocation: string;
  ownerRole: string; adminRole: string; storeManagerRole: string;
};

function actor(permissions: readonly Permission[], scope: Partial<Actor['scope']> = {}, userId = 'actor_user'): Actor {
  return { userId, membershipId: `m_${userId}`, permissions: [...permissions], scope: { ...noScope, ...scope } };
}

const countryManagerPermissions = defaultRoles.find((role) => role.name === 'Country Manager')!.permissions;
const orgAdminPermissions = defaultRoles.find((role) => role.name === 'Organization Admin')!.permissions;

beforeEach(async () => {
  const [pk, ae] = await Geography.create([
    { orgId, kind: 'COUNTRY', code: 'PK', name: 'Pakistan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true },
    { orgId, kind: 'COUNTRY', code: 'AE', name: 'UAE', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
  ]);
  const [karachi, dubai] = await Geography.create([
    { orgId, kind: 'CITY', parentId: pk!._id.toString(), code: 'KHI', name: 'Karachi', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true },
    { orgId, kind: 'CITY', parentId: ae!._id.toString(), code: 'DXB', name: 'Dubai', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
  ]);
  const store = await Store.create({
    orgId, countryId: pk!._id.toString(), cityId: karachi!._id.toString(), name: 'Karachi', slug: 'karachi',
    timezone: 'Asia/Karachi', currency: 'PKR', active: true,
  });
  const location = await InventoryLocation.create({
    orgId, storeId: store._id.toString(), countryId: pk!._id.toString(), cityId: karachi!._id.toString(),
    name: 'Karachi hub', code: 'KHI-1', fulfilsOnlineOrders: true, active: true,
  });
  const roles = await Role.create(defaultRoles.map((role) => ({ orgId, name: role.name, system: true, permissions: [...role.permissions] })));
  const byName = (name: string) => roles.find((role) => role.name === name)!._id.toString();
  ids = {
    pk: pk!._id.toString(), ae: ae!._id.toString(), karachi: karachi!._id.toString(), dubai: dubai!._id.toString(),
    karachiStore: store._id.toString(), karachiLocation: location._id.toString(),
    ownerRole: byName('Owner'), adminRole: byName('Organization Admin'), storeManagerRole: byName('Store Manager'),
  };
});

async function member(roleId: string, scope: Partial<Actor['scope']>, email: string) {
  const user = await StaffUser.create({ email, name: email, passwordHash: 'x', status: 'ACTIVE' });
  return Membership.create({ orgId, userId: user._id.toString(), roleId, status: 'ACTIVE', scope: { ...noScope, ...scope } });
}

describe('hierarchical staff scope', () => {
  it('lets a country manager grant cities, stores and locations inside their country', async () => {
    const manager = actor(countryManagerPermissions, { countryIds: [ids.pk] });
    const result = await service.invite(orgId, manager, {
      email: 'store@example.com',
      name: 'Store Lead',
      roleId: ids.storeManagerRole,
      scope: { ...noScope, cityIds: [ids.karachi], storeIds: [ids.karachiStore], locationIds: [ids.karachiLocation] },
    });
    expect(result.membershipId).toMatch(/^[a-f0-9]{24}$/);
  });

  it('refuses a city in another country and ids that do not exist', async () => {
    const manager = actor(countryManagerPermissions, { countryIds: [ids.pk] });
    const invite = (scope: Partial<Actor['scope']>) => service.invite(orgId, manager, {
      email: 'x@example.com', name: 'X', roleId: ids.storeManagerRole, scope: { ...noScope, ...scope },
    });
    await expect(invite({ cityIds: [ids.dubai] })).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
    await expect(invite({ all: true })).rejects.toMatchObject({ status: 403 });
    await expect(invite({ storeIds: ['0123456789abcdef01234567'] })).rejects.toMatchObject({ code: 'INVALID_SCOPE' });
    await expect(invite({ cityIds: [ids.pk] })).rejects.toMatchObject({ code: 'INVALID_SCOPE' });
  });

  it('shows a country manager only staff inside their country', async () => {
    await member(ids.storeManagerRole, { cityIds: [ids.karachi] }, 'khi@example.com');
    await member(ids.storeManagerRole, { cityIds: [ids.dubai] }, 'dxb@example.com');
    const staff = await service.listStaff(orgId, actor(countryManagerPermissions, { countryIds: [ids.pk] }));
    expect(staff.map((row) => row.email)).toEqual(['khi@example.com']);
  });
});

describe('privilege boundaries', () => {
  it('stops an organization admin from disabling or re-scoping the owner', async () => {
    const owner = await member(ids.ownerRole, { all: true }, 'owner@example.com');
    const admin = actor(orgAdminPermissions, { all: true });
    await expect(
      service.updateMembership(orgId, admin, { membershipId: owner._id.toString(), status: 'DISABLED' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.updateMembership(orgId, admin, { membershipId: owner._id.toString(), scope: { ...noScope, cityIds: [ids.karachi] } }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await Membership.findOne({ orgId, _id: owner._id }).lean())?.status).toBe('ACTIVE');
  });

  it('stops staff from editing or deleting a custom role more powerful than themselves', async () => {
    const powerful = await Role.create({ orgId, name: 'Powerful', system: false, permissions: [...permissionKeys] });
    const admin = actor(orgAdminPermissions, { all: true });
    await expect(
      service.updateRole(orgId, admin, { roleId: powerful._id.toString(), permissions: ['catalog.view'] }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(service.deleteRole(orgId, admin, powerful._id.toString())).rejects.toMatchObject({ status: 403 });
  });

  it('stops staff from changing their own role or scope', async () => {
    const own = await member(ids.storeManagerRole, { cityIds: [ids.karachi] }, 'self@example.com');
    const self = actor(countryManagerPermissions, { countryIds: [ids.pk] }, own.userId);
    await expect(
      service.updateMembership(orgId, self, { membershipId: own._id.toString(), scope: { ...noScope, countryIds: [ids.pk] } }),
    ).rejects.toMatchObject({ code: 'CANNOT_MODIFY_SELF' });
  });

  it('never reads or changes another organization’s staff', async () => {
    const other = await Membership.create({
      orgId: 'org_b', userId: 'u_b', roleId: ids.storeManagerRole, status: 'ACTIVE', scope: { ...noScope, all: true },
    });
    const owner = actor(permissionKeys, { all: true });
    await expect(
      service.updateMembership(orgId, owner, { membershipId: other._id.toString(), status: 'DISABLED' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
