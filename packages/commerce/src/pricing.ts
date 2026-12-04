import { AppError } from '@gnm/shared';

/**
 * Pricing settings for one market. Prices are authored once in the base currency (AED);
 * other markets derive theirs from an exchange rate unless a product overrides them.
 */
export interface MarketPricing {
  code: string;
  currency: string;
  /** Currency every product's base price is stored in. */
  baseCurrency: string;
  /** True for the market whose currency is the base currency (no conversion). */
  base: boolean;
  /** Units of `currency` per 1 unit of `baseCurrency`, times 1,000,000. Integer only. */
  rateMicros: number | null;
  /** Percentage markup in basis points (1500 = 15%), applied before rounding. */
  markupBasisPoints: number;
  /** Converted prices are rounded up to a multiple of this many minor units (1000 = Rs 10). */
  roundToMinor: number;
}

export interface PriceMoney {
  amountMinor: number;
  currency: string;
}

export interface ResolvedPrice extends PriceMoney {
  source: 'BASE' | 'CONVERTED' | 'OVERRIDE';
}

const MICROS = 1_000_000n;
const BASIS_POINTS = 10_000n;

export function resolveMarketPrice(input: {
  base: PriceMoney;
  override?: PriceMoney | null;
  market: MarketPricing;
}): ResolvedPrice {
  const { base, override, market } = input;
  if (base.currency !== market.baseCurrency) {
    throw new AppError('BASE_CURRENCY_MISMATCH', 409, 'Product base price is not in the base currency');
  }
  if (override) {
    if (override.currency !== market.currency) {
      throw new AppError('MARKET_PRICE_CURRENCY_MISMATCH', 409, 'Market price override uses another currency');
    }
    assertMinor(override.amountMinor);
    return { amountMinor: override.amountMinor, currency: override.currency, source: 'OVERRIDE' };
  }
  assertMinor(base.amountMinor);
  if (market.base) {
    return { amountMinor: base.amountMinor, currency: base.currency, source: 'BASE' };
  }
  if (market.rateMicros === null || !Number.isSafeInteger(market.rateMicros) || market.rateMicros <= 0) {
    throw new AppError('EXCHANGE_RATE_UNAVAILABLE', 503, `No exchange rate is set for market ${market.code}`);
  }
  if (!Number.isSafeInteger(market.markupBasisPoints) || market.markupBasisPoints < 0) {
    throw new AppError('INVALID_MARKUP', 500, 'Market markup must be a non-negative integer');
  }
  const step = BigInt(Math.max(1, Math.trunc(market.roundToMinor)));
  // Both currencies here use two decimal places, so minor units convert directly.
  const numerator =
    BigInt(base.amountMinor) * BigInt(market.rateMicros) * (BASIS_POINTS + BigInt(market.markupBasisPoints));
  const denominator = MICROS * BASIS_POINTS * step;
  const steps = (numerator + denominator - 1n) / denominator; // round up to the step
  return { amountMinor: Number(steps * step), currency: market.currency, source: 'CONVERTED' };
}

function assertMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new AppError('INVALID_PRICE', 400, 'Prices must be non-negative integer minor units');
  }
}

/** Parses a decimal exchange rate string such as "75.812345" into integer micros without floats. */
export function rateToMicros(rate: string): number {
  const match = /^(\d{1,9})(?:\.(\d{1,12}))?$/.exec(rate.trim());
  if (!match) throw new AppError('INVALID_EXCHANGE_RATE', 400, 'Exchange rate must be a positive decimal');
  const whole = BigInt(match[1] ?? '0');
  const fraction = (match[2] ?? '').padEnd(6, '0').slice(0, 6);
  const micros = whole * MICROS + BigInt(fraction);
  if (micros <= 0n) throw new AppError('INVALID_EXCHANGE_RATE', 400, 'Exchange rate must be positive');
  return Number(micros);
}

/** Prices one product variant for a market: its override for that market if any, else the converted base price. */
export function priceVariantForMarket(
  variant: { price: PriceMoney; marketPrices?: ReadonlyArray<PriceMoney & { marketCode: string }> | null },
  market: MarketPricing,
): ResolvedPrice {
  const override = variant.marketPrices?.find((price) => price.marketCode === market.code) ?? null;
  return resolveMarketPrice({ base: variant.price, override, market });
}

/** Formats integer rate micros back to a decimal string ("75812345" -> "75.812345"). */
export function microsToRate(micros: number): string {
  const whole = Math.trunc(micros / 1_000_000);
  const fraction = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

/** Guards automatic rate updates: rejects non-positive rates and moves beyond `maxChangeBasisPoints`. */
export function acceptRateUpdate(previousMicros: number | null, nextMicros: number, maxChangeBasisPoints = 2000): boolean {
  if (!Number.isSafeInteger(nextMicros) || nextMicros <= 0) return false;
  if (previousMicros === null || previousMicros <= 0) return true;
  const change = BigInt(Math.abs(nextMicros - previousMicros)) * 10_000n;
  return change <= BigInt(previousMicros) * BigInt(maxChangeBasisPoints);
}
