import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import {
  buildApp,
  type AdminIdentityService,
  type CatalogService,
} from './app.js';

const owner: Actor = {
  userId: 'owner_1',
  membershipId: 'membership_owner',
  permissions: ['staff.manage', 'roles.manage', 'catalog.view'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};

const catalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

function identity(calls: Array<Record<string, unknown>>): AdminIdentityService {
  return {
    async listRoles(orgId, actor) {
      calls.push({ method: 'listRoles', orgId, actor });
      return [{ id: 'role_1', name: 'Store Manager', system: true, permissions: ['catalog.view'] }];
    },
    async createRole(orgId, actor, input) {
      calls.push({ method: 'createRole', orgId, actor, input });
      return { id: 'role_2', system: false, ...input };
    },
    async updateRole(orgId, actor, input) {
      calls.push({ method: 'updateRole', orgId, actor, input });
      return { id: input.roleId, name: input.name ?? 'Role', system: false, permissions: input.permissions ?? [] };
    },
    async deleteRole(orgId, actor, roleId) {
      calls.push({ method: 'deleteRole', orgId, actor, roleId });
    },
    async listStaff(orgId, actor) {
      calls.push({ method: 'listStaff', orgId, actor });
      return [];
    },
    async invite(orgId, actor, input) {
      calls.push({ method: 'invite', orgId, actor, input });
      return { membershipId: 'membership_2', delivery: 'NOT_CONFIGURED' };
    },
    async updateMembership(orgId, actor, input) {
      calls.push({ method: 'updateMembership', orgId, actor, input });
      return { membershipId: input.membershipId, status: input.status ?? 'ACTIVE' };
    },
    async acceptInvitation(orgId, input) {
      calls.push({ method: 'acceptInvitation', orgId, input });
    },
  };
}

describe('admin identity routes', () => {
  it('creates roles and invitations under the authenticated organization', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      adminIdentity: identity(calls),
      adminOrgId: 'org_a',
      resolveSession: async () => ({ orgId: 'org_a', actor: owner }),
    });
    const roleResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/roles',
      headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      payload: { name: 'Custom role', permissions: ['catalog.view'], orgId: 'org_b' },
    });
    expect(roleResponse.statusCode).toBe(201);
    const inviteResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invitations',
      headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      payload: {
        email: 'staff@example.test',
        name: 'Staff Member',
        roleId: 'role_1',
        scope: { all: false, countryIds: [], cityIds: [], storeIds: ['store_1'], locationIds: [] },
        orgId: 'org_b',
      },
    });
    expect(inviteResponse.statusCode).toBe(201);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: 'createRole', orgId: 'org_a' }),
      expect.objectContaining({ method: 'invite', orgId: 'org_a' }),
    ]));
    await app.close();
  });

  it('accepts a one-time invitation only against the configured organization', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      adminIdentity: identity(calls),
      adminOrgId: 'org_a',
      resolveSession: async () => null,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/invitations/accept',
      payload: { token: 'a'.repeat(40), name: 'New Staff', password: 'very-secure-password', orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(204);
    expect(calls[0]).toMatchObject({ method: 'acceptInvitation', orgId: 'org_a' });
    await app.close();
  });
});
