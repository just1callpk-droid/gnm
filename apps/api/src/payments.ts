import {
  InventoryLevel,
  InventoryLocation,
  Order,
  PaymentEvent,
  Refund,
  runTransaction,
  type DatabaseSession,
  type StoredOrder,
  type StoredRefund,
} from '@gnm/db';
import type {
  PaymentProvider,
  PaymentProviderName,
  VerifiedPaymentWebhook,
  WebhookRequest,
} from '@gnm/payments';
import { AppError, requirePermission, type Actor } from '@gnm/shared';
import type {
  PaymentOperationsService,
  PaymentProviderActor,
  PaymentRefundRecord,
} from './app.js';

function isDuplicateKey(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}

async function accessibleLocationIds(orgId: string, actor: Actor): Promise<string[] | null> {
  if (actor.scope.all) return null;
  const ids = new Set(actor.scope.locationIds);
  const branches: Array<Record<string, unknown>> = [];
  if (actor.scope.storeIds.length) branches.push({ storeId: { $in: actor.scope.storeIds } });
  if (actor.scope.cityIds.length) branches.push({ cityId: { $in: actor.scope.cityIds } });
  if (actor.scope.countryIds.length) branches.push({ countryId: { $in: actor.scope.countryIds } });
  if (branches.length) {
    const locations = await InventoryLocation.find({ orgId, $or: branches }).select('_id').lean();
    for (const location of locations) ids.add(location._id.toString());
  }
  return [...ids];
}

function mapRefund(document: StoredRefund): PaymentRefundRecord {
  return {
    id: document._id.toString(),
    orderId: document.orderId,
    provider: document.provider as PaymentProviderName,
    amountMinor: document.amountMinor,
    currency: document.currency,
    status: document.status,
  };
}

async function releaseReservations(order: StoredOrder, session: DatabaseSession): Promise<void> {
  if (order.inventoryReleasedAt || order.inventoryCommittedAt) return;
  for (const line of order.lines) {
    await InventoryLevel.updateOne(
      {
        orgId: order.orgId,
        variantSku: line.variantSku,
        locationId: order.fulfillmentLocationId,
        reserved: { $gte: line.quantity },
      },
      { $inc: { reserved: -line.quantity } },
      { session },
    );
  }
}

async function applyPaymentOutcome(
  order: StoredOrder,
  event: VerifiedPaymentWebhook,
  session: DatabaseSession,
): Promise<void> {
  const update: Record<string, unknown> = {};
  let nextStatus: string | null = null;
  if (event.outcome === 'SUCCEEDED' && ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(order.status)) {
    nextStatus = 'PAID';
    update['payment.status'] = 'PAID';
  } else if (event.outcome === 'FAILED' && order.status === 'PENDING_PAYMENT') {
    nextStatus = 'PAYMENT_FAILED';
    update['payment.status'] = 'FAILED';
  } else if (event.outcome === 'REFUNDED' && order.status !== 'REFUNDED') {
    nextStatus = 'REFUNDED';
    update['payment.status'] = 'REFUNDED';
    update['payment.refundedMinor'] = order.totals.totalMinor;
    await releaseReservations(order, session);
    update.inventoryReleasedAt = order.inventoryCommittedAt ? order.inventoryReleasedAt : new Date();
  } else if (
    event.outcome === 'PARTIALLY_REFUNDED' &&
    !['REFUNDED', 'PARTIALLY_REFUNDED'].includes(order.status)
  ) {
    nextStatus = 'PARTIALLY_REFUNDED';
    update['payment.status'] = 'PARTIALLY_REFUNDED';
  }

  if (!nextStatus) return;
  const now = new Date();
  update.status = nextStatus;
  await Order.updateOne(
    { orgId: order.orgId, _id: order._id },
    {
      $set: update,
      $push: {
        statusHistory: {
          status: nextStatus,
          at: now,
          actorId: `provider:${order.payment.provider}`,
        },
      },
    },
    { session },
  );
}

async function completeRefund(
  orgId: string,
  orderId: string,
  event: VerifiedPaymentWebhook,
  session: DatabaseSession,
): Promise<void> {
  if (!event.externalRefundId) return;
  const refundIdentifiers: Array<Record<string, string>> = [
    { externalId: event.externalRefundId },
  ];
  if (/^[a-f0-9]{24}$/i.test(event.externalRefundId)) {
    refundIdentifiers.push({ _id: event.externalRefundId });
  }
  const refund = await Refund.findOne({
    orgId,
    orderId,
    $or: refundIdentifiers,
  }).session(session);
  if (!refund || refund.status === 'COMPLETED') return;
  refund.status = event.outcome === 'FAILED' ? 'FAILED' : 'COMPLETED';
  if (event.outcome === 'FAILED') refund.failureCode = 'PROVIDER_REJECTED';
  await refund.save({ session });
}

export function createMongoPaymentOperationsService(
  providers: Partial<Record<PaymentProviderName, PaymentProvider>>,
): PaymentOperationsService {
  return {
    async processWebhook(
      orgId: string,
      actor: PaymentProviderActor,
      input: WebhookRequest,
    ) {
      const provider = providers[actor.id];
      if (!provider) throw new AppError('PAYMENT_PROVIDER_NOT_CONFIGURED', 503, 'Payment provider is not configured');
      const event = provider.verifyWebhook(input);
      try {
        return await runTransaction(async (session) => {
          const duplicate = await PaymentEvent.findOne({
            orgId,
            provider: actor.id,
            eventId: event.eventId,
          }).session(session).lean();
          if (duplicate) return { accepted: true as const, duplicate: true };

          const order = await Order.findOne({
            orgId,
            'payment.provider': actor.id,
            'payment.externalId': event.externalPaymentId,
          }).session(session).lean();

          await PaymentEvent.create([{
            orgId,
            provider: actor.id,
            eventId: event.eventId,
            type: event.type,
            externalPaymentId: event.externalPaymentId,
            ...(event.externalRefundId ? { externalRefundId: event.externalRefundId } : {}),
            outcome: event.outcome,
            payloadHash: event.payloadHash,
            processingStatus: order ? 'PROCESSED' : 'IGNORED',
            ...(order ? { orderId: order._id.toString() } : {}),
          }], { session });

          if (order) {
            await applyPaymentOutcome(order, event, session);
            await completeRefund(orgId, order._id.toString(), event, session);
          }
          return { accepted: true as const, duplicate: false };
        });
      } catch (error) {
        if (isDuplicateKey(error)) return { accepted: true, duplicate: true };
        throw error;
      }
    },

    async refund(orgId, actor, input) {
      requirePermission(actor, 'orders.refund');
      const previous = await Refund.findOne({ orgId, idempotencyKey: input.idempotencyKey }).lean();
      if (previous) return mapRefund(previous);

      const locationIds = await accessibleLocationIds(orgId, actor);
      if (locationIds?.length === 0) throw new AppError('NOT_FOUND', 404, 'Order not found');
      const order = await Order.findOne({
        orgId,
        _id: input.orderId,
        ...(locationIds ? { fulfillmentLocationId: { $in: locationIds } } : {}),
      }).lean();
      if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
      if (order.payment.provider === 'cod' || !order.payment.externalId) {
        throw new AppError('REFUND_PROVIDER_UNAVAILABLE', 409, 'This order has no online payment to refund');
      }
      if (!['PAID', 'CONFIRMED', 'PREPARING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED', 'PARTIALLY_REFUNDED', 'RETURNED'].includes(order.status)) {
        throw new AppError('ORDER_NOT_REFUNDABLE', 409, 'The order is not in a refundable state');
      }

      const allocated = await Refund.aggregate<{ total: number }>([
        {
          $match: {
            orgId,
            orderId: order._id.toString(),
            status: { $in: ['PENDING_PROVIDER', 'SUBMITTED', 'COMPLETED'] },
          },
        },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } },
      ]);
      const refundableMinor = order.totals.totalMinor - (allocated[0]?.total ?? 0);
      if (input.amountMinor > refundableMinor) {
        throw new AppError('REFUND_AMOUNT_EXCEEDS_BALANCE', 409, 'Refund amount exceeds the remaining paid balance');
      }

      const provider = providers[order.payment.provider as PaymentProviderName];
      if (!provider) throw new AppError('PAYMENT_PROVIDER_NOT_CONFIGURED', 503, 'Payment provider is not configured');
      const refund = await Refund.create({
        orgId,
        orderId: order._id.toString(),
        provider: order.payment.provider,
        amountMinor: input.amountMinor,
        currency: order.currency,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        status: 'PENDING_PROVIDER',
        actorUserId: actor.userId,
      });

      try {
        const result = await provider.refund({
          orgId,
          refundId: refund._id.toString(),
          externalPaymentId: order.payment.externalId,
          amountMinor: input.amountMinor,
          currency: order.currency,
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
        });
        refund.externalId = result.externalId;
        refund.status = result.status;
        await refund.save();
        return mapRefund(refund.toObject());
      } catch (error) {
        refund.status = 'FAILED';
        refund.failureCode = error instanceof AppError ? error.code : 'PROVIDER_ERROR';
        await refund.save();
        throw error;
      }
    },
  };
}
