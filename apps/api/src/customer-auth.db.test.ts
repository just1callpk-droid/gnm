import { describe, expect, it } from 'vitest';
import { Customer, CustomerEmailVerification } from '@gnm/db';
import { useTestDatabase } from '../test/db.js';
import { createMongoCustomerAuthService, type EmailVerificationNotifier } from './customer-auth.js';

const orgId = 'org_a';
const secret = 'a-test-secret-that-is-long-enough-for-hs256';
const password = 'a-secure-customer-password';

function setup() {
  const sent: Array<{ email: string; code: string }> = [];
  const notifier: EmailVerificationNotifier = {
    async send({ email, code }) {
      sent.push({ email, code });
      return 'SENT';
    },
  };
  const service = createMongoCustomerAuthService(secret, { async send() {} }, notifier);
  return { sent, service };
}

describe('customer email verification', () => {
  useTestDatabase();

  it('creates an unverified account, blocks login, then signs in with the emailed code', async () => {
    const { sent, service } = setup();
    const result = await service.register(orgId, { email: 'a@example.com', name: 'Ana', password });
    expect(result).toEqual({ email: 'a@example.com', verificationRequired: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.code).toMatch(/^\d{6}$/);

    await expect(service.login(orgId, { email: 'a@example.com', password })).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });

    const session = await service.verifyEmail(orgId, { email: 'a@example.com', code: sent[0]!.code });
    expect(session.accessToken).toBeTruthy();
    expect((await Customer.findOne({ orgId, email: 'a@example.com' }).lean())?.emailVerified).toBe(true);
    expect(await CustomerEmailVerification.countDocuments({ orgId })).toBe(0);

    await expect(service.login(orgId, { email: 'a@example.com', password })).resolves.toMatchObject({ accessToken: expect.any(String) });
    // The code works once.
    await expect(service.verifyEmail(orgId, { email: 'a@example.com', code: sent[0]!.code })).rejects.toMatchObject({ code: 'INVALID_CODE' });
  });

  it('locks the code after five wrong guesses, even for the right code afterwards', async () => {
    const { sent, service } = setup();
    await service.register(orgId, { email: 'b@example.com', name: 'Bo', password });
    const right = sent[0]!.code;
    const wrong = right === '000000' ? '111111' : '000000';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(service.verifyEmail(orgId, { email: 'b@example.com', code: wrong })).rejects.toMatchObject({ code: 'INVALID_CODE' });
    }
    await expect(service.verifyEmail(orgId, { email: 'b@example.com', code: right })).rejects.toMatchObject({ code: 'INVALID_CODE' });
  });

  it('rejects an expired code', async () => {
    const { sent, service } = setup();
    await service.register(orgId, { email: 'c@example.com', name: 'Cy', password });
    await CustomerEmailVerification.updateMany({ orgId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(service.verifyEmail(orgId, { email: 'c@example.com', code: sent[0]!.code })).rejects.toMatchObject({ code: 'INVALID_CODE' });
  });

  it('limits resends to one a minute and restarts an unverified sign-up instead of blocking the email', async () => {
    const { sent, service } = setup();
    await service.register(orgId, { email: 'd@example.com', name: 'Di', password });
    await expect(service.resendVerification(orgId, 'd@example.com')).rejects.toMatchObject({ code: 'RESEND_TOO_SOON' });
    await CustomerEmailVerification.updateMany({ orgId }, { $set: { sentAt: new Date(Date.now() - 61_000) } });
    await service.resendVerification(orgId, 'd@example.com');
    expect(sent).toHaveLength(2);
    // Registering again while unverified is allowed and sends a fresh code; the old one stops working.
    await service.register(orgId, { email: 'd@example.com', name: 'Di Two', password });
    expect(sent).toHaveLength(3);
    await expect(service.verifyEmail(orgId, { email: 'd@example.com', code: sent[0]!.code === sent[2]!.code ? '999999' : sent[0]!.code })).rejects.toMatchObject({ code: 'INVALID_CODE' });
    await expect(service.verifyEmail(orgId, { email: 'd@example.com', code: sent[2]!.code })).resolves.toMatchObject({ customer: { name: 'Di Two' } });
    // Once verified the email is taken, and resending says nothing.
    await expect(service.register(orgId, { email: 'd@example.com', name: 'X', password })).rejects.toMatchObject({ code: 'CUSTOMER_EXISTS' });
    await expect(service.resendVerification(orgId, 'd@example.com')).resolves.toBeUndefined();
  });

  it('refuses to register when no email can be sent', async () => {
    const service = createMongoCustomerAuthService(secret, { async send() {} });
    await expect(service.register(orgId, { email: 'e@example.com', name: 'Ed', password })).rejects.toMatchObject({ code: 'EMAIL_NOT_CONFIGURED' });
  });

  it('keeps accounts created before verification existed signing in normally', async () => {
    const { service } = setup();
    await service.register(orgId, { email: 'f@example.com', name: 'Flo', password });
    await Customer.updateOne({ orgId, email: 'f@example.com' }, { $unset: { emailVerified: 1 } });
    await expect(service.login(orgId, { email: 'f@example.com', password })).resolves.toMatchObject({ accessToken: expect.any(String) });
  });
});
