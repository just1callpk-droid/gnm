import { jwtVerify, SignJWT } from 'jose';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';

import { Customer, CustomerEmailVerification, CustomerPasswordResetToken, LoyaltyAccount, Order, Referral, runTransaction } from '@gnm/db';
import { AppError } from '@gnm/shared';
import type { CustomerAuthResult, CustomerAuthService } from './app.js';
import { hashPassword, verifyPassword, type PasswordResetNotifier } from './auth.js';

const CUSTOMER_TOKEN_TTL_SECONDS = 60 * 60;
const issuer = 'giftsnmoments-commerce';
const audience = 'giftsnmoments-storefront';
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_CODE_MAX_ATTEMPTS = 5;

/** Sends the sign-up code. NOT_CONFIGURED means no email provider is set up, so nothing was sent. */
export interface EmailVerificationNotifier {
  send(input: { email: string; name: string; code: string; expiresAt: Date }): Promise<'SENT' | 'NOT_CONFIGURED'>;
}

export class DisabledEmailVerificationNotifier implements EmailVerificationNotifier {
  async send(): Promise<'NOT_CONFIGURED'> {
    return 'NOT_CONFIGURED';
  }
}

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
  verificationNotifier: EmailVerificationNotifier = new DisabledEmailVerificationNotifier(),
): CustomerAuthService {
  const key = new TextEncoder().encode(secret);

  // Keyed hash: a leaked database alone cannot be used to brute-force the 6-digit codes.
  const hashCode = (orgId: string, customerId: string, code: string) =>
    createHmac('sha256', secret).update(`${orgId}:${customerId}:${code}`).digest('hex');

  async function sendVerificationCode(
    orgId: string,
    customer: { _id: { toString(): string }; email: string; name: string },
  ): Promise<void> {
    const customerId = customer._id.toString();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
    await CustomerEmailVerification.findOneAndUpdate(
      { orgId, customerId },
      { $set: { codeHash: hashCode(orgId, customerId, code), expiresAt, attempts: 0, sentAt: now } },
      { upsert: true, setDefaultsOnInsert: true },
    );
    const status = await verificationNotifier.send({ email: customer.email, name: customer.name, code, expiresAt });
    if (status !== 'SENT') {
      throw new AppError('EMAIL_NOT_CONFIGURED', 503, 'Email delivery is not available right now. Please try again later.');
    }
  }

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
      if (!customer || customer.emailVerified === false) throw new Error('customer not found');
      return customer;
    } catch {
      throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired customer session');
    }
  }

  return {
    async register(orgId, input) {
      const existing = await Customer.findOne({ orgId, email: input.email }).select('+passwordHash').lean();
      if (existing && existing.emailVerified !== false) {
        throw new AppError('CUSTOMER_EXISTS', 409, 'An account already exists for this email');
      }
      const passwordHash = await hashPassword(input.password);
      // An unverified sign-up can be restarted: the latest name and password win, and a new code is sent.
      const customer = existing
        ? await Customer.findOneAndUpdate(
            { orgId, _id: existing._id },
            { $set: { name: input.name, passwordHash } },
            { new: true },
          ).lean()
        : await Customer.create({
            orgId,
            email: input.email,
            name: input.name,
            passwordHash,
            status: 'ACTIVE',
            emailVerified: false,
            marketingConsent: false,
            addresses: [],
          });
      if (!customer) throw new AppError('CUSTOMER_NOT_FOUND', 404, 'Account not found');
      await sendVerificationCode(orgId, customer);
      return { email: customer.email, verificationRequired: true as const };
    },

    async verifyEmail(orgId, input) {
      const invalid = () => new AppError('INVALID_CODE', 400, 'That code is incorrect or has expired');
      const customer = await Customer.findOne({ orgId, email: input.email, status: 'ACTIVE' }).lean();
      if (!customer || customer.emailVerified !== false) throw invalid();
      const customerId = customer._id.toString();
      const record = await CustomerEmailVerification.findOne({ orgId, customerId }).lean();
      if (!record || record.expiresAt.getTime() < Date.now() || record.attempts >= EMAIL_CODE_MAX_ATTEMPTS) throw invalid();
      // Count the attempt before comparing so parallel guesses cannot exceed the limit.
      const counted = await CustomerEmailVerification.findOneAndUpdate(
        { orgId, customerId, attempts: { $lt: EMAIL_CODE_MAX_ATTEMPTS } },
        { $inc: { attempts: 1 } },
        { new: true },
      ).lean();
      if (!counted) throw invalid();
      const expected = Buffer.from(counted.codeHash, 'hex');
      const actual = Buffer.from(hashCode(orgId, customerId, input.code), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw invalid();
      await Customer.updateOne({ orgId, _id: customer._id }, { $set: { emailVerified: true } });
      await CustomerEmailVerification.deleteOne({ orgId, customerId });
      return issue(orgId, customer);
    },

    async resendVerification(orgId, email) {
      const customer = await Customer.findOne({ orgId, email, status: 'ACTIVE' }).lean();
      // Same quiet answer whether or not the account exists or is already verified.
      if (!customer || customer.emailVerified !== false) return;
      const record = await CustomerEmailVerification.findOne({ orgId, customerId: customer._id.toString() }).lean();
      if (record && Date.now() - record.sentAt.getTime() < EMAIL_CODE_RESEND_COOLDOWN_MS) {
        throw new AppError('RESEND_TOO_SOON', 429, 'Please wait a minute before asking for another code');
      }
      await sendVerificationCode(orgId, customer);
    },

    async login(orgId, input) {
      const customer = await Customer.findOne({ orgId, email: input.email, status: 'ACTIVE' })
        .select('+passwordHash')
        .lean();
      if (!customer || !(await verifyPassword(input.password, customer.passwordHash))) {
        throw new AppError('UNAUTHORIZED', 401, 'Invalid email or password');
      }
      if (customer.emailVerified === false) {
        throw new AppError('EMAIL_NOT_VERIFIED', 403, 'Please verify your email with the code we sent you');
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
