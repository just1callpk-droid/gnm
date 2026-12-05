import { AppError, currencyCodeSchema } from '@gnm/shared';

export interface CheckoutLineInput {
  sku: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface CheckoutInput {
  currency: string;
  lines: readonly CheckoutLineInput[];
  discountMinor: number;
  deliveryMinor: number;
  /** Fixed per-order platform fee of the market; taxed like delivery. */
  platformFeeMinor?: number;
  taxRateBasisPoints: number;
}

function assertMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError('INVALID_MONEY', 400, `${name} must be a non-negative integer`);
  }
}

export function calculateCheckout(input: CheckoutInput) {
  const currency = currencyCodeSchema.parse(input.currency);
  if (input.lines.length === 0) throw new AppError('EMPTY_CART', 400, 'Cart has no items');
  assertMinor(input.discountMinor, 'discountMinor');
  assertMinor(input.deliveryMinor, 'deliveryMinor');
  const platformFeeMinor = input.platformFeeMinor ?? 0;
  assertMinor(platformFeeMinor, 'platformFeeMinor');
  if (!Number.isSafeInteger(input.taxRateBasisPoints) || input.taxRateBasisPoints < 0) {
    throw new AppError('INVALID_TAX_RATE', 400, 'Tax rate must use non-negative basis points');
  }

  const lines = input.lines.map((line) => {
    if (!line.sku || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      throw new AppError('INVALID_CART_LINE', 400, 'Every cart line needs a SKU and positive quantity');
    }
    assertMinor(line.unitPriceMinor, 'unitPriceMinor');
    return { ...line, totalMinor: line.unitPriceMinor * line.quantity };
  });
  const subtotalMinor = lines.reduce((sum, line) => sum + line.totalMinor, 0);
  if (input.discountMinor > subtotalMinor) {
    throw new AppError('INVALID_DISCOUNT', 400, 'Discount cannot exceed merchandise subtotal');
  }
  const taxableMinor = subtotalMinor - input.discountMinor + input.deliveryMinor + platformFeeMinor;
  const taxMinor = Math.round((taxableMinor * input.taxRateBasisPoints) / 10_000);
  return {
    currency,
    subtotalMinor,
    discountMinor: input.discountMinor,
    deliveryMinor: input.deliveryMinor,
    platformFeeMinor,
    taxableMinor,
    taxMinor,
    totalMinor: taxableMinor + taxMinor,
    lines,
  };
}

export interface DeliveryQuoteInput {
  now: Date;
  timezoneOffsetMinutes: number;
  cutoffLocalHour: number;
  capacityRemaining: number;
  baseChargeMinor: number;
  sameDaySurchargeMinor: number;
  freeDeliveryAboveMinor?: number;
  subtotalMinor: number;
  currency: string;
}

export function quoteDelivery(input: DeliveryQuoteInput) {
  currencyCodeSchema.parse(input.currency);
  assertMinor(input.baseChargeMinor, 'baseChargeMinor');
  assertMinor(input.sameDaySurchargeMinor, 'sameDaySurchargeMinor');
  const localTime = new Date(input.now.getTime() + input.timezoneOffsetMinutes * 60_000);
  const sameDayAvailable = localTime.getUTCHours() < input.cutoffLocalHour && input.capacityRemaining > 0;
  const free = input.freeDeliveryAboveMinor !== undefined && input.subtotalMinor >= input.freeDeliveryAboveMinor;
  return {
    currency: input.currency,
    sameDayAvailable,
    chargeMinor: free ? 0 : input.baseChargeMinor + (sameDayAvailable ? input.sameDaySurchargeMinor : 0),
  };
}

export interface InventorySnapshot {
  onHand: number;
  reserved: number;
}

export function reserveInventory(snapshot: InventorySnapshot, quantity: number): InventorySnapshot {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new AppError('INVALID_QUANTITY', 400, 'Reservation quantity must be a positive integer');
  }
  const available = snapshot.onHand - snapshot.reserved;
  if (available < quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock');
  return { onHand: snapshot.onHand, reserved: snapshot.reserved + quantity };
}
export * from './pricing.js';
export * from './delivery.js';
