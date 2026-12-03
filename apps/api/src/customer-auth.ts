import { jwtVerify, SignJWT } from 'jose';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { Customer, CustomerPasswordResetToken, LoyaltyAccount, Order, Referral, runTransaction } from '@gnm/db';
import { AppError } from '@gnm/shared';
import type { CustomerAuthResult, CustomerAuthService } from './app.js';
import { hashPassword, verifyPassword, type PasswordResetNotifier } from './auth.js';

const CUSTOMER_TOKEN_TTL_SECONDS = 60 * 60;
const issuer = 'giftsnmoments-commerce';
const audience = 'giftsnmoments-storefront';
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function mapCustomer(customer: { _id: { toString(): string }; email: string; name: string }) {
  return { id: customer._id.toString(), email: customer.email, name: customer.name };
}

function mapProfile(customer: {
  _id: { toString(): string };
  email: string;
  name: string;
  phone?: string;
  addresses: Array<{ id: string; label: string; country: string; city: string; line1: string; postalCode?: string }>;
}) {
  return {
    ...mapCustomer(customer),
    ...(customer.phone ? { phone: customer.phone } : {}),
    addresses: customer.addresses.map((address) => ({
      id: address.id,
      label: address.label,
      country: address.country,
      city: address.city,
      line1: address.line1,
      ...(address.postalCode ? { postalCode: address.postalCode } : {}),
    })),
  };
}

async function profileWithBenefits(orgId: string, customer: Parameters<typeof mapProfile>[0]) {
  const [loyalty, referral] = await Promise.all([
    LoyaltyAccount.findOne({ orgId, customerId: customer._id.toString() }).select('pointsBalance').lean(),
    Referral.findOne({ orgId, customerId: customer._id.toString(), active: true }).select('code').lean(),
  ]);
  return {
    ...mapProfile(customer),
    loyaltyPoints: loyalty?.pointsBalance ?? 0,
    ...(referral?.code ? { referralCode: referral.code } : {}),
  };
}

export function createMongoCustomerAuthService(
  secret: string,
  notifier: PasswordResetNotifier,
): CustomerAuthService {
  const key = new TextEncoder().encode(secret);

  async function issue(
    orgId: string,
    customer: { _id: { toString(): string }; email: string; name: string },
  ): Promise<CustomerAuthResult> {
    const accessToken = await new SignJWT({ orgId, kind: 'customer' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(customer._id.toString())
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(`${CUSTOMER_TOKEN_TTL_SECONDS}s`)
      .sign(key);
    return {
      accessToken,
      expiresIn: CUSTOMER_TOKEN_TTL_SECONDS,
      customer: mapCustomer(customer),
    };
  }

  async function authenticatedCustomer(orgId: string, token: string) {
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer,
        audience,
      });
      if (payload.kind !== 'customer' || payload.orgId !== orgId || typeof payload.sub !== 'string') {
        throw new Error('invalid customer token');
      }
      const customer = await Customer.findOne({
        orgId,
        _id: payload.sub,
        status: 'ACTIVE',
      }).lean();
      if (!customer) throw new Error('customer not found');
      return customer;
    } catch {
      throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired customer session');
    }
  }

  return {
    async register(orgId, input) {
      const existing = await Customer.findOne({ orgId, email: input.email }).lean();
      if (existing) throw new AppError('CUSTOMER_EXISTS', 409, 'An account already exists for this email');
      const customer = await Customer.create({
        orgId,
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(input.password),
        status: 'ACTIVE',
        marketingConsent: false,
        addresses: [],
      });
      return issue(orgId, customer);
    },

    async login(orgId, input) {
      const customer = await Customer.findOne({ orgId, email: input.email, status: 'ACTIVE' })
        .select('+passwordHash')
        .lean();
      if (!customer || !(await verifyPassword(input.password, customer.passwordHash))) {
        throw new AppError('UNAUTHORIZED', 401, 'Invalid email or password');
      }
      return issue(orgId, customer);
    },

    async profile(orgId, token) {
      const customer = await authenticatedCustomer(orgId, token);
      return profileWithBenefits(orgId, customer);
    },

    async orders(orgId, token) {
      const customer = await authenticatedCustomer(orgId, token);
      const orders = await Order.find({ orgId, 'customer.email': customer.email })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      return orders.map((order) => ({
        id: order._id.toString(),
        number: order.number,
        status: order.status,
        totalMinor: order.totals.totalMinor,
        currency: order.currency,
      }));
    },

    async updateProfile(orgId, token, input) {
      const authenticated = await authenticatedCustomer(orgId, token);
      const customer = await Customer.findOneAndUpdate(
        { orgId, _id: authenticated._id, status: 'ACTIVE' },
        {
          $set: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.marketingConsent !== undefined ? { marketingConsent: input.marketingConsent } : {}),
          },
        },
        { new: true, runValidators: true },
      ).lean();
      if (!customer) throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired customer session');
      return profileWithBenefits(orgId, customer);
    },

    async addAddress(orgId, token, input) {
      const authenticated = await authenticatedCustomer(orgId, token);
      if (authenticated.addresses.length >= 20) {
        throw new AppError('ADDRESS_LIMIT_REACHED', 409, 'A maximum of 20 saved addresses is allowed');
      }
      const address = { id: randomUUID(), ...input };
      const result = await Customer.updateOne(
        { orgId, _id: authenticated._id, status: 'ACTIVE' },
        { $push: { addresses: address } },
        { runValidators: true },
      );
      if (result.matchedCount !== 1) throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired customer session');
      return address;
    },

    async deleteAddress(orgId, token, addressId) {
      const authenticated = await authenticatedCustomer(orgId, token);
      const result = await Customer.updateOne(
        { orgId, _id: authenticated._id, status: 'ACTIVE', 'addresses.id': addressId },
        { $pull: { addresses: { id: addressId } } },
      );
      if (result.matchedCount !== 1) throw new AppError('NOT_FOUND', 404, 'Address not found');
    },

    async requestPasswordReset(orgId, email) {
      const customer = await Customer.findOne({ orgId, email, status: 'ACTIVE' }).lean();
      if (!customer) {
        await hashPassword(randomBytes(16).toString('hex'));
        return;
      }
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      await CustomerPasswordResetToken.updateMany(
        { orgId, customerId: customer._id.toString(), usedAt: { $exists: false } },
        { $set: { usedAt: new Date() } },
      );
      await CustomerPasswordResetToken.create({
        orgId,
        customerId: customer._id.toString(),
        tokenHash: hashOpaqueToken(token),
        expiresAt,
      });
      await notifier.send({ email: customer.email, name: customer.name, token, expiresAt });
    },

    async resetPassword(orgId, input) {
      const passwordHash = await hashPassword(input.password);
      await runTransaction(async (session) => {
        const resetToken = await CustomerPasswordResetToken.findOneAndUpdate(
          {
            orgId,
            tokenHash: hashOpaqueToken(input.token),
            usedAt: { $exists: false },
            expiresAt: { $gt: new Date() },
          },
          { $set: { usedAt: new Date() } },
          { new: true, session },
        ).lean();
        if (!resetToken) throw new AppError('INVALID_OR_EXPIRED_RESET_TOKEN', 400, 'Password reset token is invalid or expired');
        const result = await Customer.updateOne(
          { orgId, _id: resetToken.customerId, status: 'ACTIVE' },
          { $set: { passwordHash } },
          { session },
        );
        if (result.matchedCount !== 1) throw new AppError('INVALID_OR_EXPIRED_RESET_TOKEN', 400, 'Password reset token is invalid or expired');
      });
    },
  };
}
