import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DisabledPaymentProvider,
  FakePaymentProvider,
  verifySafepayWebhook,
} from './index.js';

const request = {
  orgId: 'org_a',
  paymentId: 'payment_1',
  amountMinor: 12900,
  currency: 'AED',
  successUrl: 'https://shop.test/payment/success',
  cancelUrl: 'https://shop.test/payment/cancel',
};

describe('payment providers', () => {
  it('uses deterministic fakes without external calls', async () => {
    const provider = new FakePaymentProvider('safepay');
    const session = await provider.createCheckout(request);
    expect(session.provider).toBe('safepay');
    expect(provider.requests).toEqual([request]);

    const refund = await provider.refund({
      orgId: 'org_a',
      refundId: 'refund_1',
      externalPaymentId: session.externalId,
      amountMinor: 2900,
      currency: 'AED',
      reason: 'Customer request',
      idempotencyKey: 'refund-key-1',
    });
    expect(refund.externalId).toBe('safepay_refund_refund_1');
    expect(provider.refundRequests).toHaveLength(1);
  });

  it('fails closed for providers without merchant configuration', async () => {
    const provider = new DisabledPaymentProvider('jazzcash');
    await expect(provider.createCheckout(request)).rejects.toMatchObject({
      code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      status: 503,
    });
    await expect(provider.refund({
      orgId: 'org_a',
      refundId: 'refund_1',
      externalPaymentId: 'payment_1',
      amountMinor: 100,
      currency: 'AED',
      reason: 'test',
      idempotencyKey: 'key_1',
    })).rejects.toMatchObject({ code: 'PAYMENT_PROVIDER_NOT_CONFIGURED' });
  });

  it('verifies current timestamped Safepay signatures before parsing JSON', () => {
    const secret = Buffer.from('webhook-secret').toString('base64');
    const rawBody = Buffer.from(JSON.stringify({
      identifier: 'evt_1',
      webhook_event_type: 'payment.completed',
      subject: { payment: { tracker: 'track_1' } },
    }));
    const timestamp = '2026-12-03T10:00:00.000Z';
    const signature = `sha256=${createHmac('sha256', Buffer.from(secret, 'base64'))
      .update(timestamp)
      .update('.')
      .update(rawBody)
      .digest('hex')}`;

    expect(verifySafepayWebhook({
      rawBody,
      signature,
      timestamp,
      eventId: 'evt_1',
      eventType: 'payment.completed',
      secret,
      now: new Date('2026-12-03T10:02:00.000Z'),
    })).toMatchObject({
      eventId: 'evt_1',
      type: 'payment.completed',
      externalPaymentId: 'track_1',
      outcome: 'SUCCEEDED',
    });
  });

  it('rejects stale or tampered Safepay webhook deliveries', () => {
    const rawBody = Buffer.from('{"data":{"tracker":"track_1","state":"PAID"}}');
    expect(() => verifySafepayWebhook({
      rawBody,
      signature: 'sha256=bad',
      timestamp: '2026-12-03T09:00:00.000Z',
      eventId: 'evt_bad',
      eventType: 'payment.completed',
      secret: Buffer.from('secret').toString('base64'),
      now: new Date('2026-12-03T10:00:00.000Z'),
    })).toThrowError(expect.objectContaining({ code: 'INVALID_WEBHOOK' }));
  });
});
