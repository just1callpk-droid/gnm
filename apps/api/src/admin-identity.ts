import { createHash, randomBytes } from 'node:crypto';
import {
  AuditEvent,
  Membership,
  Role,
  StaffInvitation,
  StaffUser,
  runTransaction,
  type StoredMembership,
  type StoredRole,
} from '@gnm/db';
import {
  AppError,
  permissionSchema,
  requirePermission,
  type Actor,
  type Permission,
} from '@gnm/shared';
import type {
  AdminIdentityService,
  AdminRoleRecord,
  AdminScope,
  AdminStaffRecord,
} from './app.js';
import { hashPassword } from './auth.js';
import { assertScopeExists, assertScopeWithin, coveredBy, scopeCoverage } from './scope.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface StaffInvitationNotifier {
  send(input: {
    email: string;
    name: string;
    token: string;
    expiresAt: Date;
  }): Promise<'SENT' | 'NOT_CONFIGURED'>;
}

export class DisabledStaffInvitationNotifier implements StaffInvitationNotifier {
  async send(): Promise<'NOT_CONFIGURED'> {
    return 'NOT_CONFIGURED';
  }
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function mapRole(role: StoredRole): AdminRoleRecord {
  return {
    id: role._id.toString(),
    name: role.name,
    system: role.system,
    permissions: role.permissions.map((permission) => permissionSchema.parse(permission)),
  };
}

function normalizedScope(scope: StoredMembership['scope'] | undefined): AdminScope {
  return {
    all: scope?.all ?? false,
    countryIds: scope?.countryIds ?? [],
    cityIds: scope?.cityIds ?? [],
    storeIds: scope?.storeIds ?? [],
    locationIds: scope?.locationIds ?? [],
  };
}

/** A new or changed scope must name real records and stay inside the actor's own (hierarchical) scope. */
async function assertGrantableScope(orgId: string, actor: Actor, scope: AdminScope): Promise<void> {
  await assertScopeExists(orgId, scope);
  await assertScopeWithin(orgId, actor, scope);
}

function assertPermissionSubset(actor: Actor, permissions: readonly Permission[]): void {
  if (permissions.some((permission) => !actor.permissions.includes(permission))) {
    throw new AppError('FORBIDDEN', 403, 'A role cannot grant permissions you do not have');
  }
}

function storedPermissions(role: Pick<StoredRole, 'permissions'>): Permission[] {
  return role.permissions.map((permission) => permissionSchema.parse(permission));
}

/** Staff may only change roles that grant nothing beyond their own permissions. */
function assertRoleManageable(actor: Actor, role: Pick<StoredRole, 'permissions'>): void {
  if (storedPermissions(role).some((permission) => !actor.permissions.includes(permission))) {
    throw new AppError('FORBIDDEN', 403, 'You cannot change a role with permissions you do not have');
  }
}

async function assignableRole(orgId: string, actor: Actor, roleId: string): Promise<StoredRole> {
  const role = await Role.findOne({ orgId, _id: roleId }).lean();
  if (!role) throw new AppError('NOT_FOUND', 404, 'Role not found');
  const permissions = role.permissions.map((permission) => permissionSchema.parse(permission));
  assertPermissionSubset(actor, permissions);
  return role;
}

async function audit(
  orgId: string,
  actorUserId: string,
  action: string,
  resourceType: string,
  resourceId: string,
): Promise<void> {
  await AuditEvent.create({ orgId, actorUserId, action, resourceType, resourceId });
}

export function createMongoAdminIdentityService(
  notifier: StaffInvitationNotifier,
): AdminIdentityService {
  return {
    async listRoles(orgId, actor) {
      requirePermission(actor, 'roles.manage');
      const roles = await Role.find({ orgId }).sort({ system: -1, name: 1 }).lean();
      return roles.map(mapRole);
    },

    async createRole(orgId, actor, input) {
      requirePermission(actor, 'roles.manage');
      assertPermissionSubset(actor, input.permissions);
      const role = await Role.create({ orgId, name: input.name, system: false, permissions: input.permissions });
      await audit(orgId, actor.userId, 'role.created', 'role', role._id.toString());
      return mapRole(role.toObject());
    },

    async updateRole(orgId, actor, input) {
      requirePermission(actor, 'roles.manage');
      if (input.permissions) assertPermissionSubset(actor, input.permissions);
      const role = await Role.findOne({ orgId, _id: input.roleId });
      if (!role) throw new AppError('NOT_FOUND', 404, 'Role not found');
      if (role.system) throw new AppError('SYSTEM_ROLE_IMMUTABLE', 409, 'System roles cannot be changed');
      assertRoleManageable(actor, role);
      if (input.name !== undefined) role.name = input.name;
      if (input.permissions !== undefined) role.permissions = input.permissions;
      await role.save();
      await audit(orgId, actor.userId, 'role.updated', 'role', role._id.toString());
      return mapRole(role.toObject());
    },

    async deleteRole(orgId, actor, roleId) {
      requirePermission(actor, 'roles.manage');
      const role = await Role.findOne({ orgId, _id: roleId }).lean();
      if (!role) throw new AppError('NOT_FOUND', 404, 'Role not found');
      if (role.system) throw new AppError('SYSTEM_ROLE_IMMUTABLE', 409, 'System roles cannot be deleted');
      assertRoleManageable(actor, role);
      if (await Membership.countDocuments({ orgId, roleId })) {
        throw new AppError('ROLE_IN_USE', 409, 'Reassign staff before deleting this role');
      }
      await Role.deleteOne({ orgId, _id: roleId });
      await audit(orgId, actor.userId, 'role.deleted', 'role', roleId);
    },

    async listStaff(orgId, actor) {
      requirePermission(actor, 'staff.manage');
      const [memberships, coverage] = await Promise.all([
        Membership.find({ orgId }).sort({ status: 1 }).lean(),
        scopeCoverage(orgId, actor.scope),
      ]);
      const visible = memberships.filter((membership) => coveredBy(coverage, normalizedScope(membership.scope)));
      const userIds = visible.map((membership) => membership.userId);
      const roleIds = visible.map((membership) => membership.roleId);
      const [users, roles] = await Promise.all([
        StaffUser.find({ _id: { $in: userIds } }).lean(),
        Role.find({ orgId, _id: { $in: roleIds } }).lean(),
      ]);
      const userById = new Map(users.map((user) => [user._id.toString(), user]));
      const roleById = new Map(roles.map((role) => [role._id.toString(), role]));
      return visible.flatMap((membership): AdminStaffRecord[] => {
        const user = userById.get(membership.userId);
        const role = roleById.get(membership.roleId);
        if (!user || !role) return [];
        return [{
          membershipId: membership._id.toString(),
          userId: user._id.toString(),
          email: user.email,
          name: user.name,
          roleId: role._id.toString(),
          roleName: role.name,
          status: membership.status,
          scope: normalizedScope(membership.scope),
        }];
      });
    },

    async invite(orgId, actor, input) {
      requirePermission(actor, 'staff.manage');
      await assertGrantableScope(orgId, actor, input.scope);
      await assignableRole(orgId, actor, input.roleId);
      const existingUser = await StaffUser.findOne({ email: input.email }).lean();
      const existingMembership = existingUser
        ? await Membership.findOne({ orgId, userId: existingUser._id.toString() }).lean()
        : null;
      if (existingMembership && existingMembership.status !== 'INVITED') {
        throw new AppError('STAFF_ALREADY_EXISTS', 409, 'This staff member already belongs to the organization');
      }
      if (existingUser && !existingMembership) {
        throw new AppError('STAFF_ACCOUNT_REQUIRES_APPROVAL', 409, 'Existing staff accounts require an approved organization-link flow');
      }

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
      const result = await runTransaction(async (session) => {
        let userId = existingUser?._id.toString();
        if (!userId) {
          const [user] = await StaffUser.create([{
            email: input.email,
            name: input.name,
            passwordHash: `invited$${randomBytes(48).toString('hex')}`,
            status: 'DISABLED',
          }], { session });
          if (!user) throw new AppError('STAFF_INVITE_FAILED', 500, 'Unable to create staff invitation');
          userId = user._id.toString();
        }

        let membershipId = existingMembership?._id.toString();
        if (membershipId) {
          await Membership.updateOne(
            { orgId, _id: membershipId, status: 'INVITED' },
            { $set: { roleId: input.roleId, scope: input.scope } },
            { session },
          );
          await StaffInvitation.updateMany(
            { orgId, membershipId, usedAt: { $exists: false } },
            { $set: { usedAt: new Date() } },
            { session },
          );
        } else {
          const [membership] = await Membership.create([{
            orgId,
            userId,
            roleId: input.roleId,
            status: 'INVITED',
            scope: input.scope,
          }], { session });
          if (!membership) throw new AppError('STAFF_INVITE_FAILED', 500, 'Unable to create staff invitation');
          membershipId = membership._id.toString();
        }

        await StaffInvitation.create([{
          orgId,
          membershipId,
          userId,
          tokenHash: tokenHash(token),
          expiresAt,
        }], { session });
        return { membershipId, userId };
      });

      const delivery = await notifier.send({ email: input.email, name: input.name, token, expiresAt });
      await audit(orgId, actor.userId, 'staff.invited', 'membership', result.membershipId);
      return { membershipId: result.membershipId, delivery };
    },

    async updateMembership(orgId, actor, input) {
      requirePermission(actor, 'staff.manage');
      const membership = await Membership.findOne({ orgId, _id: input.membershipId });
      if (!membership) throw new AppError('NOT_FOUND', 404, 'Staff membership not found');
      const currentScope = normalizedScope(membership.scope);
      if (!coveredBy(await scopeCoverage(orgId, actor.scope), currentScope)) {
        throw new AppError('NOT_FOUND', 404, 'Staff membership not found');
      }
      if (membership.userId === actor.userId) {
        if (input.status === 'DISABLED') {
          throw new AppError('CANNOT_DISABLE_SELF', 409, 'You cannot disable your own membership');
        }
        if (input.roleId !== undefined || input.scope !== undefined) {
          throw new AppError('CANNOT_MODIFY_SELF', 409, 'Another administrator must change your own role or scope');
        }
      }
      const currentRole = await Role.findOne({ orgId, _id: membership.roleId }).lean();
      if (currentRole) {
        try {
          assertRoleManageable(actor, currentRole);
        } catch {
          throw new AppError('FORBIDDEN', 403, 'You cannot change staff who hold permissions you do not have');
        }
      }
      if (input.roleId) await assignableRole(orgId, actor, input.roleId);
      if (input.scope) await assertGrantableScope(orgId, actor, input.scope);
      if (input.status === 'ACTIVE' && membership.status === 'INVITED') {
        throw new AppError('INVITATION_ACCEPTANCE_REQUIRED', 409, 'Invited staff must accept their invitation');
      }
      if (input.roleId !== undefined) membership.roleId = input.roleId;
      if (input.scope !== undefined) membership.scope = input.scope;
      if (input.status !== undefined) membership.status = input.status;
      await membership.save();
      await audit(orgId, actor.userId, 'staff.updated', 'membership', membership._id.toString());
      return { membershipId: membership._id.toString(), status: membership.status };
    },

    async acceptInvitation(orgId, input) {
      const passwordHash = await hashPassword(input.password);
      await runTransaction(async (session) => {
        const invitation = await StaffInvitation.findOneAndUpdate(
          { orgId, tokenHash: tokenHash(input.token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
          { $set: { usedAt: new Date() } },
          { new: true, session },
        ).lean();
        if (!invitation) throw new AppError('INVALID_OR_EXPIRED_INVITATION', 400, 'Invitation is invalid or expired');
        const membership = await Membership.findOne({
          orgId,
          _id: invitation.membershipId,
          userId: invitation.userId,
          status: 'INVITED',
        }).session(session);
        if (!membership) throw new AppError('INVALID_OR_EXPIRED_INVITATION', 400, 'Invitation is invalid or expired');
        const userResult = await StaffUser.updateOne(
          { _id: invitation.userId, status: 'DISABLED' },
          { $set: { name: input.name, passwordHash, status: 'ACTIVE' } },
          { session },
        );
        if (userResult.matchedCount !== 1) {
          throw new AppError('INVALID_OR_EXPIRED_INVITATION', 400, 'Invitation is invalid or expired');
        }
        membership.status = 'ACTIVE';
        await membership.save({ session });
      });
    },
  };
}
