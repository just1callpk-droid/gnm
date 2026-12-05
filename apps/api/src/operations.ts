import { isValidObjectId } from 'mongoose';
import {
  AuditEvent,
  Customer,
  InventoryLevel,
  InventoryMovement,
  LoyaltyAccount,
  LoyaltyEntry,
  Order,
  Refund,
  runTransaction,
  type StoredInventoryLevel,
  type StoredOrder,
} from '@gnm/db';
import {
  AppError,
  assertOrderTransition,
  orderStatusSchema,
  requirePermission,
  type Actor,
  type OrderStatus,
} from '@gnm/shared';
import type {
  AdminInventoryRecord,
  AdminOperationsService,
  AdminOrderDetail,
  AdminOrderRecord,
} from './app.js';
import { commitOrderInventory, releaseOrderInventory, undoOrderClaims } from './order-lifecycle.js';
import { accessibleLocationIds } from './scope.js';

/** Payment states change only through the payment provider, never by hand. */
const PROVIDER_ONLY_STATUSES: readonly OrderStatus[] = ['PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED'];
const REFUND_STATUSES: readonly OrderStatus[] = ['REFUNDED', 'PARTIALLY_REFUNDED'];

function mapOrder(document: StoredOrder): AdminOrderRecord {
  return {
    id: document._id.toString(),
    number: document.number,
    status: orderStatusSchema.parse(document.status),
    fulfillmentLocationId: document.fulfillmentLocationId,
    currency: document.currency,
    totalMinor: document.totals.totalMinor,
    paymentProvider: document.payment.provider,
    paymentStatus: document.payment.status,
    refundedMinor: document.payment.refundedMinor ?? 0,
    customerName: document.customer.name,
    ...(document.attention ? { attention: document.attention } : {}),
    ...(document.delivery?.date ? { deliveryDate: document.delivery.date } : {}),
    ...(document.createdAt ? { createdAt: document.createdAt.toISOString() } : {}),
  };
}

function plainMap(value: unknown): Record<string, string> {
  if (value instanceof Map) return Object.fromEntries(value.entries()) as Record<string, string>;
  if (value && typeof value === 'object') return value as Record<string, string>;
  return {};
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Loads one order the actor may operate on; another org's or out-of-scope order is a 404. */
async function scopedOrderFilter(orgId: string, actor: Actor, orderId: string) {
  if (!isValidObjectId(orderId)) throw new AppError('NOT_FOUND', 404, 'Order not found');
  const locations = await accessibleLocationIds(orgId, actor);
  if (locations?.length === 0) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return { orgId, _id: orderId, ...(locations ? { fulfillmentLocationId: { $in: locations } } : {}) };
}

function mapInventory(document: StoredInventoryLevel): AdminInventoryRecord {
  return {
    id: document._id.toString(),
    productId: document.productId,
    variantSku: document.variantSku,
    locationId: document.locationId,
    onHand: document.onHand,
    reserved: document.reserved,
    reorderPoint: document.reorderPoint,
  };
}

export function createMongoAdminOperationsService(): AdminOperationsService {
  return {
    async listOrders(orgId, actor, input) {
      requirePermission(actor, 'orders.view');
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations?.length === 0) return [];
      const search = input.q
        ? (() => {
            const pattern = new RegExp(escapeRegex(input.q), 'i');
            return { $or: [{ number: pattern }, { 'customer.email': pattern }, { 'customer.name': pattern }] };
          })()
        : {};
      const documents = await Order.find({
        orgId,
        ...(locations ? { fulfillmentLocationId: { $in: locations } } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.attention ? { attention: { $exists: true } } : {}),
        ...search,
      })
        .sort({ createdAt: -1 })
        .limit(input.limit)
        .lean();
      return documents.map(mapOrder);
    },

    async getOrder(orgId, actor, orderId): Promise<AdminOrderDetail> {
      requirePermission(actor, 'orders.view');
      const filter = await scopedOrderFilter(orgId, actor, orderId);
      const [order, refunds] = await Promise.all([
        Order.findOne(filter).lean(),
        Refund.find({ orgId, orderId }).sort({ createdAt: -1 }).lean(),
      ]);
      if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
      return {
        ...mapOrder(order),
        customer: order.customer,
        shippingAddress: order.shippingAddress,
        lines: order.lines.map((line) => ({
          productId: line.productId,
          variantSku: line.variantSku,
          title: line.title,
          quantity: line.quantity,
          unitPriceMinor: line.unitPriceMinor,
          totalMinor: line.totalMinor,
          personalization: plainMap(line.personalization),
        })),
        totals: order.totals,
        ...(order.delivery
          ? { delivery: { date: order.delivery.date, sameDay: order.delivery.sameDay, ...(order.delivery.slotCode ? { slotCode: order.delivery.slotCode } : {}) } }
          : {}),
        ...(order.giftMessage ? { giftMessage: order.giftMessage } : {}),
        ...(order.recipient ? { recipient: order.recipient } : {}),
        ...(order.surpriseGift ? { surpriseGift: true } : {}),
        ...(order.deliveryInstructions ? { deliveryInstructions: order.deliveryInstructions } : {}),
        statusHistory: order.statusHistory.map((entry) => ({
          status: entry.status,
          at: entry.at.toISOString(),
          actorId: entry.actorId,
          ...(entry.note ? { note: entry.note } : {}),
        })),
        refunds: refunds.map((refund) => ({
          id: refund._id.toString(),
          amountMinor: refund.amountMinor,
          status: refund.status,
          reason: refund.reason,
          ...(refund.createdAt ? { createdAt: refund.createdAt.toISOString() } : {}),
        })),
      };
    },

    async transitionOrder(orgId, actor, input) {
      requirePermission(actor, 'orders.manage');
      if (PROVIDER_ONLY_STATUSES.includes(input.status)) {
        throw new AppError('PAYMENT_STATUS_PROVIDER_ONLY', 409, 'Payment status changes come only from the payment provider');
      }
      if (REFUND_STATUSES.includes(input.status)) requirePermission(actor, 'orders.refund');
      const filter = await scopedOrderFilter(orgId, actor, input.orderId);

      return runTransaction(async (session) => {
        const order = await Order.findOne(filter).session(session);
        if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
        const currentStatus = orderStatusSchema.parse(order.status);
        assertOrderTransition(currentStatus, input.status);
        if (REFUND_STATUSES.includes(input.status) && order.payment.provider !== 'cod') {
          throw new AppError('USE_REFUND_ENDPOINT', 409, 'Online payments are refunded through the payment provider');
        }

        const now = new Date();
        const stored = order.toObject() as StoredOrder;
        if (input.status === 'CANCELLED') {
          const set = await undoOrderClaims(stored, session);
          if (set.inventoryReleasedAt) order.inventoryReleasedAt = set.inventoryReleasedAt as Date;
          if (set['discounts.restoredAt'] && order.discounts) order.discounts.restoredAt = set['discounts.restoredAt'] as Date;
        }
        if (input.status === 'REFUNDED') {
          const released = await releaseOrderInventory(stored, session);
          if (released) order.inventoryReleasedAt = released;
          order.payment.status = 'REFUNDED';
          order.payment.refundedMinor = order.totals.totalMinor;
        }
        if (input.status === 'DELIVERED' && !order.inventoryCommittedAt) {
          const committed = await commitOrderInventory(stored, session);
          if (committed) order.inventoryCommittedAt = committed;
          if (order.payment.provider === 'cod' && order.payment.status === 'COD_PENDING') {
            order.payment.status = 'COD_COLLECTED';
          }
          const points = Math.floor(order.totals.totalMinor / 100);
          if (points > 0) {
            const customer = await Customer.findOne({
              orgId,
              email: order.customer.email,
              status: 'ACTIVE',
            }).session(session).select('_id').lean();
            if (customer) {
              const customerId = customer._id.toString();
              const account = await LoyaltyAccount.findOneAndUpdate(
                { orgId, customerId },
                { $setOnInsert: { pointsBalance: 0, lifetimePoints: 0 } },
                { new: true, upsert: true, session },
              );
              if (account) {
                const entry = await LoyaltyEntry.updateOne(
                  { orgId, kind: 'ORDER_DELIVERED', referenceId: order._id.toString() },
                  { $setOnInsert: { accountId: account._id.toString(), customerId, points } },
                  { upsert: true, session },
                );
                if (entry.upsertedCount === 1) {
                  await LoyaltyAccount.updateOne(
                    { orgId, _id: account._id },
                    { $inc: { pointsBalance: points, lifetimePoints: points } },
                    { session },
                  );
                }
              }
            }
          }
        }

        order.status = input.status;
        order.statusHistory.push({
          status: input.status,
          at: now,
          actorId: actor.userId,
          ...(input.note ? { note: input.note } : {}),
        });
        await order.save({ session });
        await AuditEvent.create(
          [{
            orgId,
            actorUserId: actor.userId,
            action: 'order.transition',
            resourceType: 'order',
            resourceId: order._id.toString(),
            metadata: { from: currentStatus, to: input.status },
          }],
          { session },
        );
        return mapOrder(order.toObject());
      });
    },

    async listInventory(orgId, actor, input) {
      requirePermission(actor, 'inventory.view');
      const locations = await accessibleLocationIds(orgId, actor);
      if (input.locationId && locations && !locations.includes(input.locationId)) {
        throw new AppError('FORBIDDEN', 403, 'Inventory location is outside your scope');
      }
      if (locations?.length === 0) return [];
      const documents = await InventoryLevel.find({
        orgId,
        ...(input.locationId
          ? { locationId: input.locationId }
          : locations
            ? { locationId: { $in: locations } }
            : {}),
      })
        .sort({ locationId: 1, variantSku: 1 })
        .limit(input.limit)
        .lean();
      return documents.map(mapInventory);
    },

    async adjustInventory(orgId, actor, input) {
      requirePermission(actor, 'inventory.manage');
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations && !locations.includes(input.locationId)) {
        throw new AppError('FORBIDDEN', 403, 'Inventory location is outside your scope');
      }

      return runTransaction(async (session) => {
        const baseFilter = {
          orgId,
          productId: input.productId,
          variantSku: input.variantSku,
          locationId: input.locationId,
        };
        const document = await InventoryLevel.findOneAndUpdate(
          input.delta < 0
            ? {
                ...baseFilter,
                $expr: {
                  $gte: [{ $add: ['$onHand', input.delta] }, '$reserved'],
                },
              }
            : baseFilter,
          {
            $inc: { onHand: input.delta },
            $setOnInsert: { reserved: 0, reorderPoint: 0 },
          },
          { new: true, upsert: input.delta > 0, session, runValidators: true },
        ).lean();
        if (!document) {
          throw new AppError(
            'INSUFFICIENT_AVAILABLE_STOCK',
            409,
            'Adjustment would reduce on-hand stock below reserved stock',
          );
        }
        await InventoryMovement.create(
          [{
            orgId,
            actorUserId: actor.userId,
            productId: input.productId,
            variantSku: input.variantSku,
            locationId: input.locationId,
            delta: input.delta,
            reason: input.reason,
            ...(input.note ? { note: input.note } : {}),
          }],
          { session },
        );
        return mapInventory(document);
      });
    },

    async transferInventory(orgId, actor, input) {
      requirePermission(actor, 'inventory.manage');
      if (input.fromLocationId === input.toLocationId) {
        throw new AppError('INVALID_TRANSFER', 400, 'Source and destination locations must differ');
      }
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations && (!locations.includes(input.fromLocationId) || !locations.includes(input.toLocationId))) {
        throw new AppError('FORBIDDEN', 403, 'A transfer location is outside your scope');
      }

      return runTransaction(async (session) => {
        const source = await InventoryLevel.findOneAndUpdate(
          {
            orgId,
            productId: input.productId,
            variantSku: input.variantSku,
            locationId: input.fromLocationId,
            $expr: { $gte: [{ $subtract: ['$onHand', input.quantity] }, '$reserved'] },
          },
          { $inc: { onHand: -input.quantity } },
          { new: true, session, runValidators: true },
        ).lean();
        if (!source) {
          throw new AppError('INSUFFICIENT_AVAILABLE_STOCK', 409, 'The source location has insufficient available stock');
        }
        const destination = await InventoryLevel.findOneAndUpdate(
          {
            orgId,
            productId: input.productId,
            variantSku: input.variantSku,
            locationId: input.toLocationId,
          },
          { $inc: { onHand: input.quantity }, $setOnInsert: { reserved: 0, reorderPoint: 0 } },
          { new: true, upsert: true, session, runValidators: true },
        ).lean();
        if (!destination) throw new AppError('TRANSFER_FAILED', 500, 'The destination stock record could not be updated');
        await InventoryMovement.create([
          {
            orgId, actorUserId: actor.userId, productId: input.productId,
            variantSku: input.variantSku, locationId: input.fromLocationId,
            delta: -input.quantity, reason: 'TRANSFER',
            note: input.note ?? `Transfer to ${input.toLocationId}`,
          },
          {
            orgId, actorUserId: actor.userId, productId: input.productId,
            variantSku: input.variantSku, locationId: input.toLocationId,
            delta: input.quantity, reason: 'TRANSFER',
            note: input.note ?? `Transfer from ${input.fromLocationId}`,
          },
        ], { session });
        return { from: mapInventory(source), to: mapInventory(destination) };
      });
    },
  };
}
