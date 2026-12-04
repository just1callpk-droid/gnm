import {
  AuditEvent,
  DeliverySlotBooking,
  GiftCard,
  InventoryLevel,
  Order,
  Promotion,
  Referral,
  runTransaction,
  type DatabaseSession,
  type StoredOrder,
} from '@gnm/db';

/** How long an online order waits for its payment before stock and discounts are released. */
export const DEFAULT_PAYMENT_WINDOW_MS = 30 * 60 * 1000;

type OrderLike = Pick<
  StoredOrder,
  '_id' | 'orgId' | 'lines' | 'fulfillmentLocationId' | 'inventoryReleasedAt' | 'inventoryCommittedAt' | 'discounts' | 'delivery'
>;

/** Gives back stock reserved at checkout. Only lines that reserved stock are touched; safe to call twice. */
export async function releaseOrderInventory(order: OrderLike, session: DatabaseSession): Promise<Date | null> {
  if (order.inventoryReleasedAt || order.inventoryCommittedAt) return null;
  for (const line of order.lines) {
    if (!line.inventoryReserved) continue;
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
  return new Date();
}

/** Turns reserved stock into shipped stock on delivery. */
export async function commitOrderInventory(order: OrderLike, session: DatabaseSession): Promise<Date | null> {
  if (order.inventoryCommittedAt || order.inventoryReleasedAt) return null;
  for (const line of order.lines) {
    if (!line.inventoryReserved) continue;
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
  return new Date();
}

/** Returns promotion uses, gift-card balance and referral uses claimed by a cancelled order. */
export async function restoreOrderDiscounts(order: OrderLike, session: DatabaseSession): Promise<Date | null> {
  const discounts = order.discounts;
  if (!discounts || discounts.restoredAt) return null;
  const { orgId } = order;
  if (discounts.promotionId) {
    await Promotion.updateOne(
      { orgId, _id: discounts.promotionId, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } },
      { session },
    );
  }
  if (discounts.giftCardId && discounts.giftCardMinor && discounts.giftCardMinor > 0) {
    await GiftCard.updateOne(
      { orgId, _id: discounts.giftCardId, status: { $in: ['ACTIVE', 'DEPLETED'] } },
      { $inc: { balanceMinor: discounts.giftCardMinor }, $set: { status: 'ACTIVE' } },
      { session },
    );
  }
  if (discounts.referralId) {
    await Referral.updateOne({ orgId, _id: discounts.referralId, uses: { $gt: 0 } }, { $inc: { uses: -1 } }, { session });
  }
  return new Date();
}

/** Frees the delivery slot an order booked. */
export async function releaseDeliverySlot(order: OrderLike, session: DatabaseSession): Promise<void> {
  const delivery = order.delivery;
  if (!delivery?.slotCode) return;
  await DeliverySlotBooking.updateOne(
    {
      orgId: order.orgId,
      policyId: delivery.policyId,
      zoneName: delivery.zoneName,
      date: delivery.date,
      slotCode: delivery.slotCode,
      booked: { $gt: 0 },
    },
    { $inc: { booked: -1 } },
    { session },
  );
}

/**
 * Everything a cancellation gives back: stock, discounts and the delivery slot. Returns the fields to
 * $set on the order. The caller sets the status and history inside the same transaction.
 */
export async function undoOrderClaims(order: OrderLike, session: DatabaseSession): Promise<Record<string, unknown>> {
  const set: Record<string, unknown> = {};
  const released = await releaseOrderInventory(order, session);
  if (released) set.inventoryReleasedAt = released;
  const restored = await restoreOrderDiscounts(order, session);
  if (restored) set['discounts.restoredAt'] = restored;
  if (!order.inventoryCommittedAt) await releaseDeliverySlot(order, session);
  return set;
}

/**
 * Cancels online orders whose payment never arrived in time and gives back everything they held.
 * Each order is cancelled in its own transaction, guarded on its status so a payment that lands at the
 * same moment wins cleanly.
 */
export async function expireUnpaidOrders(orgId: string, now = new Date(), limit = 100): Promise<number> {
  const due = await Order.find({
    orgId,
    status: { $in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] },
    'payment.expiresAt': { $lte: now },
  })
    .select('_id')
    .limit(limit)
    .lean();
  let expired = 0;
  for (const { _id } of due) {
    const done = await runTransaction(async (session) => {
      const order = await Order.findOne({
        orgId,
        _id,
        status: { $in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] },
        'payment.expiresAt': { $lte: now },
      }).session(session).lean();
      if (!order) return false;
      const set = await undoOrderClaims(order, session);
      await Order.updateOne(
        { orgId, _id, status: order.status },
        {
          $set: { ...set, status: 'CANCELLED', 'payment.status': 'EXPIRED' },
          $push: { statusHistory: { status: 'CANCELLED', at: now, actorId: 'system:payment-expiry', note: 'Payment not received in time' } },
        },
        { session },
      );
      await AuditEvent.create(
        [{ orgId, actorUserId: 'system:payment-expiry', action: 'order.payment_expired', resourceType: 'order', resourceId: _id.toString() }],
        { session },
      );
      return true;
    });
    if (done) expired += 1;
  }
  return expired;
}
