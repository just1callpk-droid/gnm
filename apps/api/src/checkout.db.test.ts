import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DeliveryPolicy,
  DeliverySlotBooking,
  Geography,
  GiftCard,
  InventoryLevel,
  InventoryLocation,
  Order,
  PricingMarket,
  Product,
  Promotion,
  Store,
  TaxRule,
} from '@gnm/db';
import { FakePaymentProvider } from '@gnm/payments';
import { useTestDatabase } from '../test/db.js';
import { createMongoCheckoutService, type checkoutSchema } from './checkout.js';
import { DEFAULT_PAYMENT_WINDOW_MS, expireUnpaidOrders } from './order-lifecycle.js';
import type { z } from 'zod';

useTestDatabase();

const orgId = 'org_a';
const otherOrgId = 'org_b';
const actor = { kind: 'storefront' as const, id: 'shopper' };
const safepay = new FakePaymentProvider('safepay');
const service = createMongoCheckoutService({ safepay });

/** A local Dubai date `offset` days from now, far enough ahead to avoid same-day cutoffs. */
function dubaiDate(offset: number): string {
  const local = new Date(Date.now() + 240 * 60_000 + offset * 24 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

let ids: { product: string; dubaiLocation: string; abuDhabiLocation: string; policy: string };

async function geography(org: string) {
  const ae = await Geography.create({
    orgId: org, kind: 'COUNTRY', code: 'AE', name: 'UAE', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true,
  });
  const [dubai, abuDhabi] = await Geography.create([
    { orgId: org, kind: 'CITY', parentId: ae._id.toString(), code: 'DXB', name: 'Dubai', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
    { orgId: org, kind: 'CITY', parentId: ae._id.toString(), code: 'AUH', name: 'Abu Dhabi', locale: 'en-AE', currency: 'AED', timezoneOffsetMinutes: 240, active: true },
  ]);
  const store = await Store.create({
    orgId: org, countryId: ae._id.toString(), cityId: dubai!._id.toString(), name: 'UAE', slug: `uae-${org}`,
    timezone: 'Asia/Dubai', currency: 'AED', active: true,
  });
  const location = (cityId: string, code: string) => ({
    orgId: org, storeId: store._id.toString(), countryId: ae._id.toString(), cityId, name: code, code,
    fulfilsOnlineOrders: true, active: true,
  });
  // Abu Dhabi is created first so "prefer the shopper's city" is what picks Dubai, not insertion order.
  const abuDhabiLocation = await InventoryLocation.create(location(abuDhabi!._id.toString(), 'AUH-1'));
  const dubaiLocation = await InventoryLocation.create(location(dubai!._id.toString(), 'DXB-1'));
  return { dubaiLocation: dubaiLocation._id.toString(), abuDhabiLocation: abuDhabiLocation._id.toString() };
}

beforeEach(async () => {
  safepay.requests.length = 0;
  await PricingMarket.create({
    orgId, code: 'AE', name: 'UAE', currency: 'AED', baseCurrency: 'AED', base: true, active: true,
    rateMode: 'MANUAL', rateMicros: null, rateSource: null, rateUpdatedAt: null, markupBasisPoints: 0, roundToMinor: 1,
  });
  const locations = await geography(orgId);
  const product = await Product.create({
    orgId, title: 'Red roses', slug: 'red-roses', description: '', status: 'ACTIVE', productType: 'flowers', vendor: 'GNM',
    tags: [], storeIds: [], personalizationFields: [], media: [], source: { kind: 'CMS' },
    variants: [
      { sku: 'ROSE-12', title: '12 roses', price: { amountMinor: 10_000, currency: 'AED' }, inventoryTracked: true },
      { sku: 'CARD', title: 'Card', price: { amountMinor: 1_000, currency: 'AED' }, inventoryTracked: false },
    ],
  });
  await InventoryLevel.create([
    { orgId, productId: product._id.toString(), variantSku: 'ROSE-12', locationId: locations.dubaiLocation, onHand: 1, reserved: 0, reorderPoint: 0 },
    { orgId, productId: product._id.toString(), variantSku: 'ROSE-12', locationId: locations.abuDhabiLocation, onHand: 5, reserved: 0, reorderPoint: 0 },
  ]);
  const policy = await DeliveryPolicy.create({
    orgId, name: 'UAE', countryCode: 'AE', currency: 'AED', timezoneOffsetMinutes: 240, maxAdvanceDays: 30, active: true,
    zones: [{
      name: 'UAE cities', cityCodes: ['Dubai', 'Abu Dhabi'], baseChargeMinor: 2_000, sameDaySurchargeMinor: 1_500, cutoffLocalHour: 16,
      slots: [
        { code: 'MORNING', label: '9am - 1pm', startHour: 9, endHour: 13, surchargeMinor: 0 },
        { code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, surchargeMinor: 500, capacity: 1 },
      ],
    }],
  });
  ids = { product: product._id.toString(), ...locations, policy: policy._id.toString() };
});

async function cartWith(lines: Array<{ sku: string; quantity: number }>, org = orgId) {
  const cart = await service.createCart(org, actor, { currency: 'AED', marketCode: 'AE' });
  for (const line of lines) {
    await service.addLine(org, actor, cart.id, cart.token, {
      productId: ids.product, variantSku: line.sku, quantity: line.quantity, personalization: {},
    });
  }
  return cart;
}

function checkoutInput(overrides: Partial<z.input<typeof checkoutSchema>> = {}): z.input<typeof checkoutSchema> {
  return {
    customer: { email: 'shopper@example.com', name: 'Sam Shopper', phone: '+971500000000' },
    shippingAddress: { country: 'AE', city: 'dubai', line1: 'Villa 1, Street 2, Jumeirah' },
    provider: 'cod',
    successUrl: 'https://shop.example/ok',
    cancelUrl: 'https://shop.example/cancel',
    delivery: { date: dubaiDate(3), slotCode: 'MORNING' },
    ...overrides,
  };
}

async function reserved(locationId: string): Promise<number> {
  const level = await InventoryLevel.findOne({ orgId, variantSku: 'ROSE-12', locationId }).lean();
  return level?.reserved ?? -1;
}

describe('checkout fulfilment location', () => {
  it("picks a location in the shopper's city, ignores a browser-sent location and flags the reserved line", async () => {
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }, { sku: 'CARD', quantity: 1 }]);
    const result = await service.checkout(orgId, actor, cart.id, cart.token, checkoutInput({ locationId: 'online-default' }));
    const order = await Order.findOne({ orgId, _id: result.orderId }).lean();
    expect(order?.fulfillmentLocationId).toBe(ids.dubaiLocation);
    expect(order?.lines.map((line) => [line.variantSku, line.inventoryReserved])).toEqual([['ROSE-12', true], ['CARD', false]]);
    expect(await reserved(ids.dubaiLocation)).toBe(1);
  });

  it('emails an order confirmation straight away for cash on delivery', async () => {
    const confirmations: Array<{ number: string; email: string; totalMinor: number }> = [];
    const notified = createMongoCheckoutService({ safepay }, {
      async orderConfirmed(order) { confirmations.push({ number: order.number, email: order.email, totalMinor: order.totalMinor }); },
    });
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const result = await notified.checkout(orgId, actor, cart.id, cart.token, checkoutInput());
    expect(result.status).toBe('CONFIRMED');
    expect(confirmations).toEqual([{ number: result.orderNumber, email: 'shopper@example.com', totalMinor: result.totalMinor }]);
  });

  it('falls back to another in-country location that has the stock', async () => {
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 2 }]);
    const result = await service.checkout(orgId, actor, cart.id, cart.token, checkoutInput());
    const order = await Order.findOne({ orgId, _id: result.orderId }).lean();
    expect(order?.fulfillmentLocationId).toBe(ids.abuDhabiLocation);
    expect(await reserved(ids.abuDhabiLocation)).toBe(2);
    expect(await reserved(ids.dubaiLocation)).toBe(0);
  });

  it('rejects the order when no location has the stock and reserves nothing', async () => {
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 6 }]);
    await expect(service.checkout(orgId, actor, cart.id, cart.token, checkoutInput())).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect(await reserved(ids.dubaiLocation)).toBe(0);
    expect(await reserved(ids.abuDhabiLocation)).toBe(0);
    expect(await Order.countDocuments({ orgId })).toBe(0);
  });

  it('falls back to a fulfilment location in another country, e.g. Multan for UAE orders', async () => {
    const pk = await Geography.create({
      orgId, kind: 'COUNTRY', code: 'PK', name: 'Pakistan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true,
    });
    const multanCity = await Geography.create({
      orgId, kind: 'CITY', parentId: pk._id.toString(), code: 'MUX', name: 'Multan', locale: 'en-PK', currency: 'PKR', timezoneOffsetMinutes: 300, active: true,
    });
    const store = await Store.create({
      orgId, countryId: pk._id.toString(), cityId: multanCity._id.toString(), name: 'Multan', slug: 'multan',
      timezone: 'Asia/Karachi', currency: 'PKR', active: true,
    });
    const multan = await InventoryLocation.create({
      orgId, storeId: store._id.toString(), countryId: pk._id.toString(), cityId: multanCity._id.toString(),
      name: 'Multan', code: 'MUX-1', fulfilsOnlineOrders: true, active: true,
    });
    await InventoryLevel.create({ orgId, productId: ids.product, variantSku: 'ROSE-12', locationId: multan._id.toString(), onHand: 20, reserved: 0, reorderPoint: 0 });
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 8 }]);
    const result = await service.checkout(orgId, actor, cart.id, cart.token, checkoutInput());
    const order = await Order.findOne({ orgId, _id: result.orderId }).lean();
    expect(order?.fulfillmentLocationId).toBe(multan._id.toString());
  });

  it("never uses another organization's location or stock", async () => {
    const other = await geography(otherOrgId);
    await InventoryLevel.create({ orgId: otherOrgId, productId: ids.product, variantSku: 'ROSE-12', locationId: other.dubaiLocation, onHand: 50, reserved: 0, reorderPoint: 0 });
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 10 }]);
    await expect(service.checkout(orgId, actor, cart.id, cart.token, checkoutInput())).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect((await InventoryLevel.findOne({ orgId: otherOrgId }).lean())?.reserved).toBe(0);
  });
});

describe('checkout delivery schedule', () => {
  it('stores the chosen date, slot and gift message and charges the slot surcharge', async () => {
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const result = await service.checkout(orgId, actor, cart.id, cart.token, checkoutInput({
      delivery: { date: dubaiDate(4), slotCode: 'EVENING' },
      giftMessage: 'Happy birthday!',
    }));
    const order = await Order.findOne({ orgId, _id: result.orderId }).lean();
    expect(order?.delivery).toEqual({ date: dubaiDate(4), slotCode: 'EVENING', sameDay: false, policyId: ids.policy, zoneName: 'UAE cities' });
    expect(order?.giftMessage).toBe('Happy birthday!');
    expect(order?.totals.deliveryMinor).toBe(2_500);
  });

  it('requires a slot when the zone has slots', async () => {
    const cart = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    await expect(service.checkout(orgId, actor, cart.id, cart.token, checkoutInput({ delivery: { date: dubaiDate(3) } })))
      .rejects.toMatchObject({ code: 'DELIVERY_SLOT_REQUIRED' });
  });

  it('enforces slot capacity per date', async () => {
    const delivery = { date: dubaiDate(5), slotCode: 'EVENING' };
    const first = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    await service.checkout(orgId, actor, first.id, first.token, checkoutInput({ delivery }));
    const second = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    await expect(service.checkout(orgId, actor, second.id, second.token, checkoutInput({ delivery })))
      .rejects.toMatchObject({ code: 'DELIVERY_SLOT_FULL' });
    expect((await DeliverySlotBooking.findOne({ orgId, date: delivery.date, slotCode: 'EVENING' }).lean())?.booked).toBe(1);
    // Another date still has room.
    const third = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    await expect(service.checkout(orgId, actor, third.id, third.token, checkoutInput({ delivery: { date: dubaiDate(6), slotCode: 'EVENING' } })))
      .resolves.toMatchObject({ status: 'CONFIRMED' });
  });
});

describe('checkout claims are given back when an unpaid order expires', () => {
  it('records discounts and a payment deadline, and expiry releases stock, slot, promotion and gift card', async () => {
    await Promotion.create({ orgId, code: 'TEN', title: '10 off', kind: 'FIXED', value: 1_000, currency: 'AED', usageLimit: 5, usageCount: 0, active: true });
    const card = await GiftCard.create({
      orgId, codeHash: createHash('sha256').update('GIFT-ABCD').digest('hex'), lastFour: 'ABCD', currency: 'AED',
      initialBalanceMinor: 3_000, balanceMinor: 3_000, status: 'ACTIVE',
    });

    // Promotion on one order, gift card on another (one code per checkout).
    const promoCart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const promoResult = await service.checkout(orgId, actor, promoCart.id, promoCart.token, checkoutInput({
      provider: 'safepay', promotionCode: 'ten', delivery: { date: dubaiDate(7), slotCode: 'EVENING' },
    }));
    const giftCart = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    const giftResult = await service.checkout(orgId, actor, giftCart.id, giftCart.token, checkoutInput({ provider: 'safepay', promotionCode: 'gift-abcd' }));

    const promoOrder = await Order.findOne({ orgId, _id: promoResult.orderId }).lean();
    const giftOrder = await Order.findOne({ orgId, _id: giftResult.orderId }).lean();
    expect(promoOrder?.status).toBe('PENDING_PAYMENT');
    expect(promoOrder?.discounts).toMatchObject({ promotionId: expect.any(String) });
    expect(giftOrder?.discounts).toMatchObject({ giftCardId: card._id.toString(), giftCardMinor: 1_000 });
    const window = promoOrder!.payment.expiresAt!.getTime() - Date.now();
    expect(window).toBeGreaterThan(DEFAULT_PAYMENT_WINDOW_MS - 60_000);
    expect(window).toBeLessThanOrEqual(DEFAULT_PAYMENT_WINDOW_MS);
    expect(await reserved(ids.dubaiLocation)).toBe(1);
    expect((await Promotion.findOne({ orgId, code: 'TEN' }).lean())?.usageCount).toBe(1);
    expect((await GiftCard.findOne({ orgId, _id: card._id }).lean())?.balanceMinor).toBe(2_000);

    const expired = await expireUnpaidOrders(orgId, new Date(Date.now() + DEFAULT_PAYMENT_WINDOW_MS + 1_000));
    expect(expired).toBe(2);
    expect((await Order.findOne({ orgId, _id: promoResult.orderId }).lean())?.status).toBe('CANCELLED');
    expect(await reserved(ids.dubaiLocation)).toBe(0);
    expect((await Promotion.findOne({ orgId, code: 'TEN' }).lean())?.usageCount).toBe(0);
    expect((await GiftCard.findOne({ orgId, _id: card._id }).lean())?.balanceMinor).toBe(3_000);
    expect((await DeliverySlotBooking.findOne({ orgId, date: dubaiDate(7), slotCode: 'EVENING' }).lean())?.booked).toBe(0);
  });
});

describe('cart quote and the fnp-style checkout details', () => {
  async function withFeeAndTax() {
    await PricingMarket.updateOne({ orgId, code: 'AE' }, { $set: { platformFeeMinor: 900 } });
    await TaxRule.create({ orgId, countryCode: 'AE', rateBasisPoints: 500, active: true });
  }

  it('quotes item total, delivery, platform fee and tax before the shopper checks out', async () => {
    await withFeeAndTax();
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const quote = await service.quote(orgId, actor, cart.id, cart.token, {
      shippingAddress: { country: 'AE', city: 'Dubai' },
      delivery: { date: dubaiDate(4), slotCode: 'EVENING' },
    });
    expect(quote).toMatchObject({
      currency: 'AED',
      subtotalMinor: 10_000,
      discountMinor: 0,
      deliveryMinor: 2_500,
      platformFeeMinor: 900,
      taxMinor: 670,
      totalMinor: 14_070,
    });
  });

  it('applies a valid coupon in the quote and rejects an unknown one', async () => {
    await Promotion.create({ orgId, code: 'SAVE10', title: '10% off', kind: 'PERCENTAGE', value: 1_000, usageCount: 0, active: true });
    await Promotion.create({ orgId: otherOrgId, code: 'OTHER', title: 'Other org', kind: 'FIXED', value: 5_000, currency: 'AED', usageCount: 0, active: true });
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const base = { shippingAddress: { country: 'AE', city: 'Dubai' }, delivery: { date: dubaiDate(4), slotCode: 'MORNING' } };
    await expect(service.quote(orgId, actor, cart.id, cart.token, { ...base, promotionCode: 'save10' }))
      .resolves.toMatchObject({ discountMinor: 1_000, promotionCode: 'SAVE10' });
    await expect(service.quote(orgId, actor, cart.id, cart.token, { ...base, promotionCode: 'OTHER' }))
      .rejects.toMatchObject({ code: 'INVALID_DISCOUNT_CODE' });
  });

  it('does not quote another cart without its token', async () => {
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    await expect(service.quote(orgId, actor, cart.id, 'wrong-token', { shippingAddress: { country: 'AE', city: 'Dubai' } }))
      .rejects.toMatchObject({ code: 'CART_NOT_FOUND' });
    await expect(service.quote(otherOrgId, actor, cart.id, cart.token, { shippingAddress: { country: 'AE', city: 'Dubai' } }))
      .rejects.toMatchObject({ code: 'CART_NOT_FOUND' });
  });

  it('stores the recipient, surprise flag, address details, instructions and platform fee on the order', async () => {
    await withFeeAndTax();
    const cart = await cartWith([{ sku: 'ROSE-12', quantity: 1 }]);
    const result = await service.checkout(orgId, actor, cart.id, cart.token, checkoutInput({
      recipient: { name: 'Rana Receiver', phone: '+971501112222' },
      surpriseGift: true,
      shippingAddress: {
        country: 'AE', city: 'Dubai', line1: '657', building: 'Marina Heights', floor: '12', directions: 'Next to the metro',
        addressType: 'OFFICE',
      },
      deliveryInstructions: 'Call before arriving',
      delivery: { date: dubaiDate(4), slotCode: 'EVENING' },
    }));
    const order = await Order.findOne({ orgId, _id: result.orderId }).lean();
    expect(order?.recipient).toEqual({ name: 'Rana Receiver', phone: '+971501112222' });
    expect(order?.surpriseGift).toBe(true);
    expect(order?.deliveryInstructions).toBe('Call before arriving');
    expect(order?.shippingAddress).toMatchObject({
      line1: '657', building: 'Marina Heights', floor: '12', directions: 'Next to the metro', addressType: 'OFFICE',
    });
    expect(order?.totals).toMatchObject({ platformFeeMinor: 900, deliveryMinor: 2_500, taxMinor: 670, totalMinor: 14_070 });
    expect(result.totalMinor).toBe(14_070);
  });

  it('rejects delivery instructions longer than 50 characters', async () => {
    const cart = await cartWith([{ sku: 'CARD', quantity: 1 }]);
    await expect(service.checkout(orgId, actor, cart.id, cart.token, checkoutInput({ deliveryInstructions: 'x'.repeat(51) })))
      .rejects.toThrow();
  });
});
