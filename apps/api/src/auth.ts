import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { jwtVerify, SignJWT } from 'jose';
import {
  Membership,
  Organization,
  PasswordResetToken,
  StaffUser,
  Role,
  runTransaction,
} from '@gnm/db';
import {
  AppError,
  actorSchema,
  permissionSchema,
  type Actor,
} from '@gnm/shared';
import type { AdminAuthResult, Session } from './app.js';

const scrypt = promisify(scryptCallback);
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export interface PasswordResetNotifier {
  send(input: { email: string; name: string; token: string; expiresAt: Date }): Promise<void>;
}

export class DisabledPasswordResetNotifier implements PasswordResetNotifier {
  async send(): Promise<void> {
    // Intentionally accept the request so account existence is never exposed.
    // Production delivery is an explicit environment gate.
  }
}

function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, saltHex, hashHex] = encoded.split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex || !/^[a-f0-9]{32}$/.test(saltHex) || !/^[a-f0-9]{128}$/.test(hashHex)) {
    return false;
  }
  const expected = Buffer.from(hashHex, 'hex');
  const actual = (await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length)) as Buffer;
  return timingSafeEqual(actual, expected);
}

async function actorForMembership(orgId: string, userId: string): Promise<Actor | null> {
  const membership = await Membership.findOne({ orgId, userId, status: 'ACTIVE' }).lean();
  if (!membership) return null;

  const role = await Role.findOne({ orgId, _id: membership.roleId }).lean();
  if (!role) return null;

  return actorSchema.parse({
    userId,
    membershipId: membership._id.toString(),
    permissions: role.permissions.map((permission: string) => permissionSchema.parse(permission)),
    scope: {
      all: membership.scope?.all ?? false,
      countryIds: membership.scope?.countryIds ?? [],
      cityIds: membership.scope?.cityIds ?? [],
      storeIds: membership.scope?.storeIds ?? [],
      locationIds: membership.scope?.locationIds ?? [],
    },
  });
}

export function createMongoAdminAuthService(
  orgId: string,
  secret: string,
): { login(email: string, password: string): Promise<AdminAuthResult> } {
  const key = new TextEncoder().encode(secret);
  return {
    async login(email, password) {
      const user = await StaffUser.findOne({ email, status: 'ACTIVE' })
        .select('+passwordHash')
        .lean();
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        throw new AppError('UNAUTHORIZED', 401, 'Invalid email or password');
      }

      const [organization, actor] = await Promise.all([
        Organization.findOne({ _id: orgId, status: 'ACTIVE' }).lean(),
        actorForMembership(orgId, user._id.toString()),
      ]);
      if (!organization || !actor) {
        throw new AppError('UNAUTHORIZED', 401, 'Invalid email or password');
      }

      const accessToken = await new SignJWT({ orgId })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(user._id.toString())
        .setIssuedAt()
        .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
        .sign(key);

      return {
        accessToken,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: { id: user._id.toString(), email: user.email, name: user.name },
        actor,
      };
    },
  };
}

export function createMongoSessionResolver(
  secret: string,
): (token: string) => Promise<Session | null> {
  const key = new TextEncoder().encode(secret);
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
      const orgId = typeof payload.orgId === 'string' ? payload.orgId : null;
      const userId = typeof payload.sub === 'string' ? payload.sub : null;
      if (!orgId || !userId) return null;

      const [user, organization, actor] = await Promise.all([
        StaffUser.findOne({ _id: userId, status: 'ACTIVE' }).lean(),
        Organization.findOne({ _id: orgId, status: 'ACTIVE' }).lean(),
        actorForMembership(orgId, userId),
      ]);
      if (!user || !organization || !actor) return null;
      return { orgId, actor };
    } catch {
      return null;
    }
  };
}

export function createMongoAdminPasswordService(notifier: PasswordResetNotifier): {
  requestReset(email: string): Promise<void>;
  reset(token: string, password: string): Promise<void>;
} {
  return {
    async requestReset(email) {
      const user = await StaffUser.findOne({ email, status: 'ACTIVE' }).lean();
      if (!user) {
        await scrypt(email, Buffer.alloc(16), 64);
        return;
      }

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      await PasswordResetToken.updateMany(
        { userId: user._id.toString(), usedAt: { $exists: false } },
        { $set: { usedAt: new Date() } },
      );
      await PasswordResetToken.create({
        userId: user._id.toString(),
        tokenHash: hashOpaqueToken(token),
        expiresAt,
      });
      await notifier.send({ email: user.email, name: user.name, token, expiresAt });
    },

    async reset(token, password) {
      const tokenHash = hashOpaqueToken(token);
      const passwordHash = await hashPassword(password);
      await runTransaction(async (session) => {
        const resetToken = await PasswordResetToken.findOneAndUpdate(
          { tokenHash, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
          { $set: { usedAt: new Date() } },
          { new: true, session },
        ).lean();
        if (!resetToken) {
          throw new AppError(
            'INVALID_OR_EXPIRED_RESET_TOKEN',
            400,
            'Password reset token is invalid or expired',
          );
        }
        const result = await StaffUser.updateOne(
          { _id: resetToken.userId, status: 'ACTIVE' },
          { $set: { passwordHash } },
          { session },
        );
        if (result.matchedCount !== 1) {
          throw new AppError(
            'INVALID_OR_EXPIRED_RESET_TOKEN',
            400,
            'Password reset token is invalid or expired',
          );
        }
      });
    },
  };
}
