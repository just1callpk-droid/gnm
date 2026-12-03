import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type CatalogService, type PaymentOperationsService } from './app.js';

const finance: Actor = {
  userId: 'finance_1',
  membershipId: 'membership_1',
  permissions: ['orders.view', 'orders.refund'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};

const catalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

function payments(calls: Array<Record<string, unknown>>): PaymentOperationsService {
  return {
    async processWebhook(orgId, actor, input) {
      calls.push({ method: 'webhook', orgId, actor, input });
      return { accepted: true, duplicate: false };
    },
    async refund(orgId, actor, input) {
      calls.push({ method: 'refund', orgId, actor, input });
      return {
        id: 'refund_1',
        orderId: input.orderId,
        provider: 'safepay',
        amountMinor: input.amountMinor,
        currency: 'AED',
        status: 'SUBMITTED',
      };
    },
  };
}

describe('payment routes', () => {
  it('uses the configured organization for public provider webhooks', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      payments: payments(calls),
      paymentWebhookOrgId: 'org_a',
      resolveSession: async () => null,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/payments/safepay',
      headers: {
        'x-sfpy-signature': 'signature',
        'x-sfpy-event-id': 'evt_1',
        'x-sfpy-event-type': 'payment.completed',
      },
      payload: { data: { tracker: 'track_1', state: 'PAID' }, orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(200);
    expect(calls[0]).toMatchObject({ method: 'webhook', orgId: 'org_a' });
    expect((calls[0]?.actor as { kind: string }).kind).toBe('provider');
    await app.close();
  });

  it('requires the refund permission and derives the tenant from the session', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      payments: payments(calls),
      resolveSession: async (token) => token === 'finance-token' ? { orgId: 'org_a', actor: finance } : null,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/order_1/refunds',
      headers: { authorization: 'Bearer finance-token', 'idempotency-key': 'refund-order-1-v1' },
      payload: { amountMinor: 2500, reason: 'Customer request', orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(201);
    expect(calls[0]).toMatchObject({
      method: 'refund',
      orgId: 'org_a',
      input: { orderId: 'order_1', amountMinor: 2500, idempotencyKey: 'refund-order-1-v1' },
    });
    await app.close();
  });
});
