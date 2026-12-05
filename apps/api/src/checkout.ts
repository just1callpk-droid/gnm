import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { calculateCheckout, priceVariantForMarket, scheduleDelivery, type MarketPricing } from '@gnm/commerce';
import {
  Cart,
  Customer,
  DeliverySlotBooking,
  Geography,
  GiftCard,
  InventoryLevel,
  InventoryLocation,
  loadPricingMarket,
  Order,
  Product,
  Promotion,
  Referral,
  TaxRule,
  runTransaction,
  type StoredCart,
  type StoredOrder,
} from '@gnm/db';
import type { CheckoutSession, PaymentProvider, PaymentProviderName } from '@gnm/payments';
import {
  AppError,
  currencyCodeSchema,
  productVariantSchema,
  type ProductVariant,
} from '@gnm/shared';
import { findDeliveryZone, sameCity } from './delivery-options.js';
import { DEFAULT_PAYMENT_WINDOW_MS } from './order-lifecycle.js';

/** Fulfilment location recorded on orders with no stock-tracked lines when no online location exists. */
export const UNASSIGNED_LOCATION = 'UNASSIGNED';

export interface StorefrontActor {
  kind: 'storefront';
  id: string;
}

export const createCartSchema = z.object({
  currency: currencyCodeSchema,
  marketCode: z.string().trim().min(2).max(12),
});

export const cartLineSchema = z.object({
  productId: z.string().min(1),
  variantSku: z.string().min(1),
  quantity: z.number().int().min(1).max(99),
  personalization: z.record(z.string(), z.string().max(500)).default({}),
});

export const checkoutSchema = z.object({
  customer: z.object({
    email: z.string().trim().toLowerCase().pipe(z.email()),
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30),
  }),
  shippingAddress: z.object({
    country: z.string().trim().length(2).transform((value) => value.toUpperCase()),
    city: z.string().trim().min(2).max(100),
    line1: z.string().trim().min(5).max(300),
    postalCode: z.string().trim().max(30).optional(),
  }),
  /** Ignored: the server chooses the fulfilment location. Accepted so older storefront builds keep working. */
  locationId: z.string().optional(),
  delivery: z
    .object({
      /** Local delivery date, YYYY-MM-DD; defaults to the earliest available day. */
      date: z.string().trim().max(10).optional(),
      slotCode: z.string().trim().min(1).max(40).optional(),
    })
    .default({}),
  giftMessage: z.string().trim().max(500).optional(),
  promotionCode: z.string().trim().max(40).optional(),
  provider: z.enum(['cod', 'safepay', 'jazzcash', 'easypaisa', 'azanpay']),
  successUrl: z.url(),
  cancelUrl: z.url(),
});

export interface CartView {
  id: string;
  currency: string;
  marketCode: string;
  status: StoredCart['status'];
  lines: Array<{
    productId: string;
    slug: string;
    title: string;
    variantSku: string;
    variantTitle: string;
    quantity: number;
    unitPriceMinor: number;
    totalMinor: number;
    imageUrl?: string;
    personalization: Record<string, string>;
  }>;
  subtotalMinor: number;
}

export interface CreatedCart extends CartView {
  token: string;
}

export interface CheckoutResult {
  orderId: string;
  orderNumber: string;
  status: string;
  totalMinor: number;
  currency: string;
  checkoutUrl?: string;
}

export interface StorefrontCheckoutService {
  createCart(
    orgId: string,
    actor: StorefrontActor,
    input: z.infer<typeof createCartSchema>,
  ): Promise<CreatedCart>;
  getCart(orgId: string, actor: StorefrontActor, cartId: string, token: string): Promise<CartView>;
  addLine(
    orgId: string,
    actor: StorefrontActor,
    cartId: string,
    token: string,
    input: z.infer<typeof cartLineSchema>,
  ): Promise<CartView>;
  removeLine(
    orgId: string,
    actor: StorefrontActor,
    cartId: string,
    token: string,
    variantSku: string,
  ): Promise<CartView>;
  checkout(
    orgId: string,
    actor: StorefrontActor,
    cartId: string,
    token: string,
    input: z.input<typeof checkoutSchema>,
  ): Promise<CheckoutResult>;
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function cartFilter(orgId: string, cartId: string, token: string) {
  return { orgId, _id: cartId, tokenHash: tokenHash(token) };
}

function mapPersonalization(value: unknown): Record<string, string> {
  if (value instanceof Map) return Object.fromEntries(value.entries()) as Record<string, string>;
  if (value && typeof value === 'object') return value as Record<string, string>;
  return {};
}

/** Loads a market's pricing settings and checks the cart's currency still matches it. */
async function marketForCart(orgId: string, cart: Pick<StoredCart, 'marketCode' | 'currency'>): Promise<MarketPricing> {
  const market = await loadPricingMarket(orgId, cart.marketCode);
  if (market.currency !== cart.currency) {
    throw new AppError('CURRENCY_MISMATCH', 409, 'Cart currency does not match its market');
  }
  return market;
}

async function hydrateCart(orgId: string, cart: StoredCart): Promise<CartView> {
  const lines: CartView['lines'] = [];
  let market: MarketPricing | null = null;
  for (const line of cart.lines) {
    const product = await Product.findOne({ orgId, _id: line.productId, status: 'ACTIVE' }).lean();
    if (!product) throw new AppError('PRODUCT_UNAVAILABLE', 409, 'A cart product is no longer available');
    const variants = z.array(productVariantSchema).parse(product.variants);
    const variant = variants.find((candidate) => candidate.sku === line.variantSku);
    if (!variant) throw new AppError('VARIANT_UNAVAILABLE', 409, 'A cart variant is no longer available');
    market ??= await marketForCart(orgId, cart);
    const unitPrice = priceVariantForMarket(variant, market);
    const image = product.media[0] as { sourceUrl?: string } | undefined;
    lines.push({
      productId: product._id.toString(),
      slug: product.slug,
      title: product.title,
      variantSku: variant.sku,
      variantTitle: variant.title,
      quantity: line.quantity,
      unitPriceMinor: unitPrice.amountMinor,
      totalMinor: unitPrice.amountMinor * line.quantity,
      ...(image?.sourceUrl ? { imageUrl: image.sourceUrl } : {}),
      personalization: mapPersonalization(line.personalization),
    });
  }
  return {
    id: cart._id.toString(),
    currency: cart.currency,
    marketCode: cart.marketCode,
    status: cart.status,
    lines,
    subtotalMinor: lines.reduce((sum, line) => sum + line.totalMinor, 0),
  };
}

async function authenticatedCart(orgId: string, cartId: string, token: string): Promise<StoredCart> {
  const cart = await Cart.findOne(cartFilter(orgId, cartId, token)).lean();
  if (!cart || cart.expiresAt.getTime() <= Date.now()) {
    throw new AppError('CART_NOT_FOUND', 404, 'Cart not found');
  }
  return cart;
}

function validatePersonalization(productFields: unknown[], values: Record<string, string>): void {
  const fields = z
    .array(
      z.object({
        key: z.string(),
        required: z.boolean().default(false),
      }),
    )
    .parse(productFields);
  const missing = fields.find((field) => field.required && !values[field.key]?.trim());
  if (missing) throw new AppError('PERSONALIZATION_REQUIRED', 400, `${missing.key} is required`);
}

function calculateDiscount(
  promotion: { kind: string; value: number; currency?: string } | null,
  subtotalMinor: number,
  currency: string,
): { discountMinor: number; freeDelivery: boolean } {
  if (!promotion) return { discountMinor: 0, freeDelivery: false };
  if (promotion.kind === 'FREE_DELIVERY') return { discountMinor: 0, freeDelivery: true };
  if (promotion.kind === 'FIXED') {
    if (promotion.currency !== currency) throw new AppError('PROMOTION_CURRENCY_MISMATCH', 409, 'Promotion currency does not match');
    return { discountMinor: Math.min(promotion.value, subtotalMinor), freeDelivery: false };
  }
  if (promotion.kind === 'PERCENTAGE') {
    return {
      discountMinor: Math.min(Math.round((subtotalMinor * promotion.value) / 10_000), subtotalMinor),
      freeDelivery: false,
    };
  }
  throw new AppError('INVALID_PROMOTION', 500, 'Unsupported promotion type');
}

function variantForSku(variants: unknown[], sku: string): ProductVariant {
  const parsed = z.array(productVariantSchema).parse(variants);
  const variant = parsed.find((candidate) => candidate.sku === sku);
  if (!variant) throw new AppError('VARIANT_UNAVAILABLE', 409, 'Product variant is unavailable');
  return variant;
}

/**
 * Chooses where an order ships from: the first active online-fulfilment location that has stock for every
 * tracked line, preferring the shopper's city, then their country. The browser never picks it.
 */
async function chooseFulfilmentLocation(
  orgId: string,
  address: { country: string; city: string },
  trackedLines: ReadonlyArray<{ variantSku: string; quantity: number }>,
): Promise<string> {
  const country = await Geography.findOne({ orgId, kind: 'COUNTRY', code: address.country, active: true }).select('_id').lean();
  const countryId = country?._id.toString();
  const [locations, cities] = await Promise.all([
    InventoryLocation.find({ orgId, fulfilsOnlineOrders: true, active: true }).sort({ _id: 1 }).select('_id countryId cityId').lean(),
    countryId
      ? Geography.find({ orgId, kind: 'CITY', parentId: countryId, active: true }).select('_id code name').lean()
      : Promise.resolve([]),
  ]);
  const shopperCityIds = new Set(
    cities.filter((city) => sameCity(city.code, address.city) || sameCity(city.name, address.city)).map((city) => city._id.toString()),
  );
  // Shopper's city first, then the rest of their country, then any other fulfilment location
  // (e.g. the Multan centre ships UAE orders when the UAE has no location of its own).
  const rank = (location: { countryId: string; cityId: string }) =>
    shopperCityIds.has(location.cityId) ? 0 : location.countryId === countryId ? 1 : 2;
  const ordered = [...locations]
    .sort((a, b) => rank(a) - rank(b))
    .map((location) => location._id.toString());

  if (trackedLines.length === 0) return ordered[0] ?? UNASSIGNED_LOCATION;
  if (ordered.length === 0) throw new AppError('INSUFFICIENT_STOCK', 409, 'These items cannot be delivered to this address');

  const levels = await InventoryLevel.find({
    orgId,
    locationId: { $in: ordered },
    variantSku: { $in: trackedLines.map((line) => line.variantSku) },
  })
    .select('locationId variantSku onHand reserved')
    .lean();
  const available = new Map(levels.map((level) => [`${level.locationId}:${level.variantSku}`, level.onHand - level.reserved]));
  const chosen = ordered.find((locationId) =>
    trackedLines.every((line) => (available.get(`${locationId}:${line.variantSku}`) ?? 0) >= line.quantity),
  );
  // The reservation inside the order transaction re-checks atomically; this only picks the location.
  if (!chosen) throw new AppError('INSUFFICIENT_STOCK', 409, 'An item in your bag is out of stock for this address');
  return chosen;
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 11000;
}

export function createMongoCheckoutService(
  providers: Partial<Record<PaymentProviderName, PaymentProvider>>,
): StorefrontCheckoutService {
  return {
    async createCart(orgId, _actor, input) {
      const parsed = createCartSchema.parse(input);
      await marketForCart(orgId, parsed);
      const token = randomBytes(32).toString('base64url');
      const cart = await Cart.create({
        orgId,
        tokenHash: tokenHash(token),
        currency: parsed.currency,
        marketCode: parsed.marketCode,
        status: 'ACTIVE',
        lines: [],
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
      return { ...(await hydrateCart(orgId, cart.toObject())), token };
    },

    async getCart(orgId, _actor, cartId, token) {
      return hydrateCart(orgId, await authenticatedCart(orgId, cartId, token));
    },

    async addLine(orgId, _actor, cartId, token, input) {
      const parsed = cartLineSchema.parse(input);
      const cart = await authenticatedCart(orgId, cartId, token);
      if (cart.status !== 'ACTIVE') throw new AppError('CART_NOT_ACTIVE', 409, 'Cart is not active');
      const product = await Product.findOne({ orgId, _id: parsed.productId, status: 'ACTIVE' }).lean();
      if (!product) throw new AppError('PRODUCT_UNAVAILABLE', 409, 'Product is unavailable');
      const variant = variantForSku(product.variants, parsed.variantSku);
      priceVariantForMarket(variant, await marketForCart(orgId, cart));
      validatePersonalization(product.personalizationFields, parsed.personalization);
      const existing = cart.lines.find((line) => line.variantSku === parsed.variantSku);
      if (existing) {
        existing.quantity = parsed.quantity;
        existing.personalization = parsed.personalization;
      } else {
        cart.lines.push(parsed);
      }
      await Cart.updateOne(cartFilter(orgId, cartId, token), { $set: { lines: cart.lines } });
      return hydrateCart(orgId, cart);
    },

    async removeLine(orgId, _actor, cartId, token, variantSku) {
      const cart = await authenticatedCart(orgId, cartId, token);
      if (cart.status !== 'ACTIVE') throw new AppError('CART_NOT_ACTIVE', 409, 'Cart is not active');
      cart.lines = cart.lines.filter((line) => line.variantSku !== variantSku);
      await Cart.updateOne(cartFilter(orgId, cartId, token), { $set: { lines: cart.lines } });
      return hydrateCart(orgId, cart);
    },

    async checkout(orgId, _actor, cartId, token, input) {
      const parsed = checkoutSchema.parse(input);
      const cart = await authenticatedCart(orgId, cartId, token);
      if (cart.status !== 'ACTIVE') throw new AppError('CART_NOT_ACTIVE', 409, 'Cart is not active');
      const view = await hydrateCart(orgId, cart);
      if (view.lines.length === 0) throw new AppError('EMPTY_CART', 400, 'Cart has no items');

      const { policy, zone } = await findDeliveryZone(orgId, parsed.shippingAddress, cart.currency);

      const now = new Date();
      const promotion = parsed.promotionCode
        ? await Promotion.findOne({ orgId, code: parsed.promotionCode.toUpperCase(), active: true }).lean()
        : null;
      const giftCard = parsed.promotionCode && !promotion
        ? await GiftCard.findOne({
            orgId,
            codeHash: createHash('sha256').update(parsed.promotionCode.toUpperCase()).digest('hex'),
            status: 'ACTIVE',
          }).lean()
        : null;
      const referral = parsed.promotionCode && !promotion && !giftCard
        ? await Referral.findOne({ orgId, code: parsed.promotionCode.toUpperCase(), active: true }).lean()
        : null;
      if (parsed.promotionCode && !promotion && !giftCard && !referral) {
        throw new AppError('INVALID_DISCOUNT_CODE', 409, 'Discount or gift card code is invalid');
      }
      if (promotion && ((promotion.startsAt && promotion.startsAt > now) || (promotion.endsAt && promotion.endsAt < now))) {
        throw new AppError('PROMOTION_INACTIVE', 409, 'Promotion is not active');
      }
      if (promotion?.usageLimit !== undefined && promotion.usageCount >= promotion.usageLimit) {
        throw new AppError('PROMOTION_USAGE_LIMIT_REACHED', 409, 'Promotion usage limit has been reached');
      }
      if (giftCard && ((giftCard.expiresAt && giftCard.expiresAt <= now) || giftCard.currency !== cart.currency)) {
        throw new AppError('GIFT_CARD_UNAVAILABLE', 409, 'Gift card is expired or uses another currency');
      }
      if (referral) {
        const referrer = await Customer.findOne({ orgId, _id: referral.customerId, status: 'ACTIVE' }).select('email').lean();
        if (!referrer || referrer.email === parsed.customer.email) {
          throw new AppError('REFERRAL_UNAVAILABLE', 409, 'Referral code cannot be used for this order');
        }
      }
      const discount = calculateDiscount(promotion, view.subtotalMinor, cart.currency);
      const giftCardDiscountMinor = giftCard ? Math.min(giftCard.balanceMinor, view.subtotalMinor) : 0;
      const referralDiscountMinor = referral
        ? Math.min(Math.round((view.subtotalMinor * referral.rewardBasisPoints) / 10_000), view.subtotalMinor)
        : 0;
      const delivery = scheduleDelivery({
        now,
        timezoneOffsetMinutes: policy.timezoneOffsetMinutes,
        cutoffLocalHour: zone.cutoffLocalHour,
        maxAdvanceDays: policy.maxAdvanceDays ?? 30,
        baseChargeMinor: zone.baseChargeMinor,
        sameDaySurchargeMinor: zone.sameDaySurchargeMinor,
        ...(zone.freeDeliveryAboveMinor != null
          ? { freeDeliveryAboveMinor: zone.freeDeliveryAboveMinor }
          : {}),
        subtotalMinor: view.subtotalMinor,
        currency: cart.currency,
        slots: zone.slots ?? [],
        ...(parsed.delivery.date ? { requestedDate: parsed.delivery.date } : {}),
        ...(parsed.delivery.slotCode ? { slotCode: parsed.delivery.slotCode } : {}),
      });
      const slotCapacity = delivery.slot?.capacity;
      if (slotCapacity === 0) throw new AppError('DELIVERY_SLOT_FULL', 409, 'That delivery time slot is fully booked');
      const orderDelivery: NonNullable<StoredOrder['delivery']> = {
        date: delivery.date,
        sameDay: delivery.sameDay,
        policyId: policy._id.toString(),
        zoneName: zone.name,
        ...(delivery.slot ? { slotCode: delivery.slot.code } : {}),
      };
      const taxRule = await TaxRule.findOne({
        orgId,
        countryCode: parsed.shippingAddress.country,
        active: true,
      }).lean();
      const totals = calculateCheckout({
        currency: cart.currency,
        lines: view.lines.map((line) => ({
          sku: line.variantSku,
          quantity: line.quantity,
          unitPriceMinor: line.unitPriceMinor,
        })),
        discountMinor: discount.discountMinor + giftCardDiscountMinor + referralDiscountMinor,
        deliveryMinor: discount.freeDelivery ? 0 : delivery.chargeMinor,
        taxRateBasisPoints: taxRule?.rateBasisPoints ?? 0,
      });

      const existing = await Order.findOne({ orgId, cartId }).lean();
      if (existing) {
        return {
          orderId: existing._id.toString(),
          orderNumber: existing.number,
          status: existing.status,
          totalMinor: existing.totals.totalMinor,
          currency: existing.currency,
          ...(existing.payment.checkoutUrl ? { checkoutUrl: existing.payment.checkoutUrl } : {}),
        };
      }

      const trackedLines: Array<{ variantSku: string; quantity: number }> = [];
      for (const line of view.lines) {
        const product = await Product.findOne({ orgId, _id: line.productId }).select('variants').lean();
        if (!product) throw new AppError('PRODUCT_UNAVAILABLE', 409, 'Product is unavailable');
        if (variantForSku(product.variants, line.variantSku).inventoryTracked) {
          trackedLines.push({ variantSku: line.variantSku, quantity: line.quantity });
        }
      }
      const locationId = await chooseFulfilmentLocation(orgId, parsed.shippingAddress, trackedLines);
      const trackedSkus = new Set(trackedLines.map((line) => line.variantSku));

      let paymentSession: CheckoutSession | null = null;
      if (parsed.provider !== 'cod') {
        const provider = providers[parsed.provider];
        if (!provider) {
          throw new AppError(
            'PAYMENT_PROVIDER_NOT_CONFIGURED',
            503,
            'Payment provider is not configured',
          );
        }
        paymentSession = await provider.createCheckout({
          orgId,
          paymentId: randomUUID(),
          amountMinor: totals.totalMinor,
          currency: cart.currency,
          successUrl: parsed.successUrl,
          cancelUrl: parsed.cancelUrl,
        });
      }

      const order = await runTransaction(async (session) => {
        if (promotion?.usageLimit !== undefined) {
          const claimed = await Promotion.updateOne(
            { orgId, _id: promotion._id, active: true, usageCount: { $lt: promotion.usageLimit } },
            { $inc: { usageCount: 1 } },
            { session },
          );
          if (claimed.modifiedCount !== 1) throw new AppError('PROMOTION_USAGE_LIMIT_REACHED', 409, 'Promotion usage limit has been reached');
        } else if (promotion) {
          await Promotion.updateOne({ orgId, _id: promotion._id, active: true }, { $inc: { usageCount: 1 } }, { session });
        }
        if (giftCard && giftCardDiscountMinor > 0) {
          const updatedCard = await GiftCard.findOneAndUpdate(
            {
              orgId,
              _id: giftCard._id,
              status: 'ACTIVE',
              balanceMinor: { $gte: giftCardDiscountMinor },
              $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
            },
            { $inc: { balanceMinor: -giftCardDiscountMinor } },
            { new: true, session },
          );
          if (!updatedCard) throw new AppError('GIFT_CARD_BALANCE_CHANGED', 409, 'Gift card balance changed; review the order and try again');
          if (updatedCard.balanceMinor === 0) {
            await GiftCard.updateOne({ orgId, _id: updatedCard._id }, { $set: { status: 'DEPLETED' } }, { session });
          }
        }
        if (referral) {
          const claimedReferral = await Referral.updateOne(
            { orgId, _id: referral._id, active: true },
            { $inc: { uses: 1 } },
            { session },
          );
          if (claimedReferral.modifiedCount !== 1) throw new AppError('REFERRAL_UNAVAILABLE', 409, 'Referral code is no longer active');
        }
        if (delivery.slot && slotCapacity !== undefined) {
          try {
            await DeliverySlotBooking.findOneAndUpdate(
              {
                orgId,
                policyId: orderDelivery.policyId,
                zoneName: orderDelivery.zoneName,
                date: orderDelivery.date,
                slotCode: delivery.slot.code,
                booked: { $lt: slotCapacity },
              },
              { $inc: { booked: 1 } },
              { upsert: true, new: true, session },
            );
          } catch (error) {
            // A full slot doesn't match the filter, so the upsert collides with the existing booking row.
            if (isDuplicateKeyError(error)) throw new AppError('DELIVERY_SLOT_FULL', 409, 'That delivery time slot is fully booked');
            throw error;
          }
        }
        for (const line of trackedLines) {
          const reserved = await InventoryLevel.findOneAndUpdate(
            {
              orgId,
              variantSku: line.variantSku,
              locationId,
              $expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, line.quantity] },
            },
            { $inc: { reserved: line.quantity } },
            { new: true, session },
          );
          if (!reserved) throw new AppError('INSUFFICIENT_STOCK', 409, 'An item in your bag is out of stock for this address');
        }

        const number = `GNM-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
        const created = new Order({
          orgId,
          number,
          cartId,
          fulfillmentLocationId: locationId,
          status: parsed.provider === 'cod' ? 'CONFIRMED' : 'PENDING_PAYMENT',
          currency: cart.currency,
          lines: view.lines.map((line) => ({
            productId: line.productId,
            variantSku: line.variantSku,
            title: line.title,
            quantity: line.quantity,
            unitPriceMinor: line.unitPriceMinor,
            totalMinor: line.totalMinor,
            personalization: line.personalization,
            inventoryReserved: trackedSkus.has(line.variantSku),
          })),
          totals: {
            subtotalMinor: totals.subtotalMinor,
            discountMinor: totals.discountMinor,
            deliveryMinor: totals.deliveryMinor,
            taxMinor: totals.taxMinor,
            totalMinor: totals.totalMinor,
          },
          customer: parsed.customer,
          shippingAddress: {
            country: parsed.shippingAddress.country,
            city: parsed.shippingAddress.city,
            line1: parsed.shippingAddress.line1,
            ...(parsed.shippingAddress.postalCode
              ? { postalCode: parsed.shippingAddress.postalCode }
              : {}),
          },
          delivery: orderDelivery,
          ...(parsed.giftMessage ? { giftMessage: parsed.giftMessage } : {}),
          ...(promotion || giftCardDiscountMinor > 0 || referral
            ? {
                discounts: {
                  ...(promotion ? { promotionId: promotion._id.toString() } : {}),
                  ...(giftCard && giftCardDiscountMinor > 0
                    ? { giftCardId: giftCard._id.toString(), giftCardMinor: giftCardDiscountMinor }
                    : {}),
                  ...(referral ? { referralId: referral._id.toString() } : {}),
                },
              }
            : {}),
          payment: {
            provider: parsed.provider,
            status: parsed.provider === 'cod' ? 'COD_PENDING' : 'SESSION_CREATED',
            ...(parsed.provider === 'cod' ? {} : { expiresAt: new Date(now.getTime() + DEFAULT_PAYMENT_WINDOW_MS) }),
            ...(paymentSession
              ? {
                  externalId: paymentSession.externalId,
                  checkoutUrl: paymentSession.checkoutUrl,
                }
              : {}),
          },
          statusHistory: [
            {
              status: parsed.provider === 'cod' ? 'CONFIRMED' : 'PENDING_PAYMENT',
              at: now,
              actorId: 'storefront',
            },
          ],
        });
        await created.save({ session });
        await Cart.updateOne({ orgId, _id: cartId }, { $set: { status: 'CONVERTED' } }, { session });
        return created;
      });

      if (parsed.provider === 'cod') {
        return {
          orderId: order._id.toString(),
          orderNumber: order.number,
          status: order.status,
          totalMinor: totals.totalMinor,
          currency: cart.currency,
        };
      }
      if (!paymentSession) throw new AppError('PAYMENT_SESSION_MISSING', 500, 'Payment session was not created');
      return {
        orderId: order._id.toString(),
        orderNumber: order.number,
        status: order.status,
        totalMinor: totals.totalMinor,
        currency: cart.currency,
        checkoutUrl: paymentSession.checkoutUrl,
      };
    },
  };
}
