import {
  Customer,
  InventoryLevel,
  InventoryLocation,
  InventoryMovement,
  LoyaltyAccount,
  LoyaltyEntry,
  Order,
  runTransaction,
  type DatabaseSession,
  type StoredInventoryLevel,
  type StoredOrder,
} from '@gnm/db';
import {
  AppError,
  assertOrderTransition,
  orderStatusSchema,
  requirePermission,
  type Actor,
} from '@gnm/shared';
import type {
  AdminInventoryRecord,
  AdminOperationsService,
  AdminOrderRecord,
} from './app.js';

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
    ...(document.createdAt ? { createdAt: document.createdAt.toISOString() } : {}),
  };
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

async function releaseReservations(order: StoredOrder, session: DatabaseSession): Promise<void> {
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

async function commitReservations(order: StoredOrder, session: DatabaseSession): Promise<void> {
  for (const line of order.lines) {
    await InventoryLevel.updateOne(
      {
        orgId: order.orgId,
        variantSku: line.variantSku,
        locationId: order.fulfillmentLocationId,
        reserved: { $gte: line.quantity },
        onHand: { $gte: line.quantity },
      },
      { $inc: { reserved: -line.quantity, onHand: -line.quantity } },
      { session },
    );
  }
}

export function createMongoAdminOperationsService(): AdminOperationsService {
  return {
    async listOrders(orgId, actor, input) {
      requirePermission(actor, 'orders.view');
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations?.length === 0) return [];
      const documents = await Order.find({
        orgId,
        ...(locations ? { fulfillmentLocationId: { $in: locations } } : {}),
        ...(input.status ? { status: input.status } : {}),
      })
        .sort({ createdAt: -1 })
        .limit(input.limit)
        .lean();
      return documents.map(mapOrder);
    },

    async transitionOrder(orgId, actor, input) {
      requirePermission(actor, 'orders.manage');
      const locations = await accessibleLocationIds(orgId, actor);
      if (locations?.length === 0) throw new AppError('NOT_FOUND', 404, 'Order not found');

      return runTransaction(async (session) => {
        const order = await Order.findOne({
          orgId,
          _id: input.orderId,
          ...(locations ? { fulfillmentLocationId: { $in: locations } } : {}),
        }).session(session);
        if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
        const currentStatus = orderStatusSchema.parse(order.status);
        assertOrderTransition(currentStatus, input.status);

        const now = new Date();
        if (
          ['CANCELLED', 'REFUNDED'].includes(input.status) &&
          !order.inventoryReleasedAt &&
          !order.inventoryCommittedAt
        ) {
          await releaseReservations(order, session);
          order.inventoryReleasedAt = now;
        }
        if (input.status === 'DELIVERED' && !order.inventoryCommittedAt) {
          await commitReservations(order, session);
          order.inventoryCommittedAt = now;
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
