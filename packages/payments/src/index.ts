import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import Safepay from '@sfpy/node-core';
import { z } from 'zod';
import { AppError, currencyCodeSchema } from '@gnm/shared';

export const paymentProviderNames = ['safepay', 'jazzcash', 'easypaisa', 'azanpay'] as const;
export type PaymentProviderName = (typeof paymentProviderNames)[number];

export interface CheckoutRequest {
  orgId: string;
  paymentId: string;
  amountMinor: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  provider: PaymentProviderName;
  externalId: string;
  checkoutUrl: string;
}

export interface RefundRequest {
  orgId: string;
  refundId: string;
  externalPaymentId: string;
  amountMinor: number;
  currency: string;
  reason: string;
  idempotencyKey: string;
}

export interface RefundResult {
  provider: PaymentProviderName;
  externalId: string;
  status: 'SUBMITTED';
}

export interface WebhookRequest {
  rawBody: Buffer;
  signature?: string;
  timestamp?: string;
  eventId?: string;
  eventType?: string;
}

export type PaymentWebhookOutcome =
  | 'PENDING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export interface VerifiedPaymentWebhook {
  eventId: string;
  type: string;
  externalPaymentId: string;
  externalRefundId?: string;
  outcome: PaymentWebhookOutcome;
  payloadHash: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(input: CheckoutRequest): Promise<CheckoutSession>;
  refund(input: RefundRequest): Promise<RefundResult>;
  verifyWebhook(input: WebhookRequest): VerifiedPaymentWebhook;
}

export class DisabledPaymentProvider implements PaymentProvider {
  constructor(public readonly name: PaymentProviderName) {}

  async createCheckout(_input: CheckoutRequest): Promise<CheckoutSession> {
    throw new AppError(
      'PAYMENT_PROVIDER_NOT_CONFIGURED',
      503,
      `${this.name} merchant configuration is not active`,
    );
  }

  async refund(_input: RefundRequest): Promise<RefundResult> {
    throw new AppError(
      'PAYMENT_PROVIDER_NOT_CONFIGURED',
      503,
      `${this.name} merchant configuration is not active`,
    );
  }

  verifyWebhook(_input: WebhookRequest): VerifiedPaymentWebhook {
    throw new AppError(
      'PAYMENT_PROVIDER_NOT_CONFIGURED',
      503,
      `${this.name} webhook configuration is not active`,
    );
  }
}

export class FakePaymentProvider implements PaymentProvider {
  readonly requests: CheckoutRequest[] = [];
  readonly refundRequests: RefundRequest[] = [];
  readonly webhookRequests: WebhookRequest[] = [];

  constructor(public readonly name: PaymentProviderName) {}

  async createCheckout(input: CheckoutRequest): Promise<CheckoutSession> {
    this.requests.push(input);
    return {
      provider: this.name,
      externalId: `${this.name}_test_${input.paymentId}`,
      checkoutUrl: `https://payments.test/${this.name}/${input.paymentId}`,
    };
  }

  async refund(input: RefundRequest): Promise<RefundResult> {
    this.refundRequests.push(input);
    return {
      provider: this.name,
      externalId: `${this.name}_refund_${input.refundId}`,
      status: 'SUBMITTED',
    };
  }

  verifyWebhook(input: WebhookRequest): VerifiedPaymentWebhook {
    this.webhookRequests.push(input);
    const body = JSON.parse(input.rawBody.toString('utf8')) as {
      eventId?: string;
      type?: string;
      externalPaymentId?: string;
      externalRefundId?: string;
      outcome?: PaymentWebhookOutcome;
    };
    if (!body.eventId || !body.type || !body.externalPaymentId || !body.outcome) {
      throw new AppError('INVALID_WEBHOOK', 400, 'Fake webhook payload is invalid');
    }
    return {
      eventId: body.eventId,
      type: body.type,
      externalPaymentId: body.externalPaymentId,
      ...(body.externalRefundId ? { externalRefundId: body.externalRefundId } : {}),
      outcome: body.outcome,
      payloadHash: createHash('sha256').update(input.rawBody).digest('hex'),
    };
  }
}

const trackerSchema = z.object({
  data: z.object({ tracker: z.object({ token: z.string().min(1) }) }),
});
const passportSchema = z.object({ data: z.string().min(1) });

function safeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function webhookRecord(rawBody: Buffer): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(rawBody.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object required');
    return parsed as Record<string, unknown>;
  } catch {
    throw new AppError('INVALID_WEBHOOK', 400, 'Webhook body is not valid JSON');
  }
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function stringValue(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === 'string' && value.length > 0);
}

function webhookOutcome(type: string, state?: string): PaymentWebhookOutcome {
  const normalized = `${type} ${state ?? ''}`.toLowerCase();
  if (normalized.includes('refund_partial') || normalized.includes('partially_refund')) {
    return 'PARTIALLY_REFUNDED';
  }
  if (normalized.includes('refunded') || normalized.includes('refund.completed')) return 'REFUNDED';
  if (
    normalized.includes('completed') ||
    normalized.includes('paid') ||
    normalized.includes('tracker_ended')
  ) return 'SUCCEEDED';
  if (
    normalized.includes('failed') ||
    normalized.includes('rejected') ||
    normalized.includes('cancel') ||
    normalized.includes('reversed')
  ) return 'FAILED';
  return 'PENDING';
}

export function verifySafepayWebhook(input: WebhookRequest & {
  secret: string;
  now?: Date;
}): VerifiedPaymentWebhook {
  if (!input.signature) throw new AppError('INVALID_WEBHOOK', 401, 'Webhook signature is required');
  if (input.timestamp) {
    const sentAt = new Date(input.timestamp);
    const now = input.now ?? new Date();
    if (!Number.isFinite(sentAt.getTime()) || Math.abs(now.getTime() - sentAt.getTime()) > 5 * 60_000) {
      throw new AppError('INVALID_WEBHOOK', 401, 'Webhook timestamp is outside the allowed window');
    }
    let decodedSecret: Buffer;
    try {
      decodedSecret = Buffer.from(input.secret, 'base64');
    } catch {
      throw new AppError('INVALID_WEBHOOK_CONFIGURATION', 500, 'Webhook secret is invalid');
    }
    const expected = `sha256=${createHmac('sha256', decodedSecret)
      .update(input.timestamp)
      .update('.')
      .update(input.rawBody)
      .digest('hex')}`;
    if (!safeEqual(expected, input.signature)) {
      throw new AppError('INVALID_WEBHOOK', 401, 'Webhook signature is invalid');
    }
  } else {
    const digest = createHmac('sha512', input.secret).update(input.rawBody).digest('hex');
    const expected = input.signature.startsWith('sha512=') ? `sha512=${digest}` : digest;
    if (!safeEqual(expected, input.signature)) {
      throw new AppError('INVALID_WEBHOOK', 401, 'Webhook signature is invalid');
    }
  }

  const body = webhookRecord(input.rawBody);
  const data = objectValue(body.data);
  const subject = objectValue(body.subject);
  const payment = objectValue(subject?.payment);
  const metadata = objectValue(data?.metadata) ?? objectValue(payment?.metadata);
  const eventId = stringValue(input.eventId, body.identifier, body.token);
  const type = stringValue(input.eventType, body.webhook_event_type, body.type);
  const externalPaymentId = stringValue(
    data?.tracker,
    payment?.tracker,
    payment?.token,
    metadata?.payment_id,
  );
  if (!eventId || !type || !externalPaymentId) {
    throw new AppError('INVALID_WEBHOOK', 400, 'Webhook event identifiers are missing');
  }
  const externalRefundId = stringValue(
    objectValue(body.refund)?.id,
    objectValue(data?.refund)?.id,
    metadata?.refund_id,
  );
  const state = stringValue(data?.state, payment?.state, payment?.status);
  return {
    eventId,
    type,
    externalPaymentId,
    ...(externalRefundId ? { externalRefundId } : {}),
    outcome: webhookOutcome(type, state),
    payloadHash: createHash('sha256').update(input.rawBody).digest('hex'),
  };
}

export class SafepayPaymentProvider implements PaymentProvider {
  readonly name = 'safepay' as const;
  private readonly client: Safepay;

  constructor(
    secretKey: string,
    private readonly apiKey: string,
    private readonly environment: 'sandbox' | 'production',
    private readonly webhookSecret?: string,
  ) {
    this.client = new Safepay(secretKey, {
      authType: 'secret',
      host:
        environment === 'sandbox'
          ? 'https://sandbox.api.getsafepay.com'
          : 'https://api.getsafepay.com',
    });
  }

  async createCheckout(input: CheckoutRequest): Promise<CheckoutSession> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new AppError('INVALID_PAYMENT_AMOUNT', 400, 'Payment amount must be a positive integer');
    }
    const currency = currencyCodeSchema.parse(input.currency);
    const [trackerPayload, passportPayload] = await Promise.all([
      this.client.payments.session.setup({
        merchant_api_key: this.apiKey,
        intent: 'CYBERSOURCE',
        mode: 'payment',
        entry_mode: 'raw',
        currency,
        amount: input.amountMinor / 100,
        metadata: { payment_id: input.paymentId, org_id: input.orgId },
      }),
      this.client.client.passport.create(),
    ]);
    const externalId = trackerSchema.parse(trackerPayload).data.tracker.token;
    const tbt = passportSchema.parse(passportPayload).data;
    return {
      provider: this.name,
      externalId,
      checkoutUrl: this.client.checkout.createCheckoutUrl({
        env: this.environment,
        tracker: externalId,
        tbt,
        source: 'hosted',
        order_id: input.paymentId,
        redirect_url: input.successUrl,
        cancel_url: input.cancelUrl,
      }),
    };
  }

  async refund(input: RefundRequest): Promise<RefundResult> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new AppError('INVALID_REFUND_AMOUNT', 400, 'Refund amount must be a positive integer');
    }
    const payload = await this.client.order.cancel.refund(input.externalPaymentId, {
      amount: input.amountMinor / 100,
      currency: currencyCodeSchema.parse(input.currency),
      reason: input.reason,
      idempotency_key: input.idempotencyKey,
      metadata: { refund_id: input.refundId, org_id: input.orgId },
    }) as unknown;
    const record = objectValue(payload);
    const data = objectValue(record?.data);
    const externalId = stringValue(data?.token, data?.id, data?.refund_id, record?.token, record?.id);
    if (!externalId) throw new AppError('INVALID_PROVIDER_RESPONSE', 502, 'Refund response is missing an identifier');
    return { provider: this.name, externalId, status: 'SUBMITTED' };
  }

  verifyWebhook(input: WebhookRequest): VerifiedPaymentWebhook {
    if (!this.webhookSecret) {
      throw new AppError('PAYMENT_WEBHOOK_NOT_CONFIGURED', 503, 'Safepay webhook secret is not configured');
    }
    return verifySafepayWebhook({ ...input, secret: this.webhookSecret });
  }
}
