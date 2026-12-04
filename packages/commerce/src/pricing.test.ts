import { describe, expect, it } from 'vitest';
import { AppError } from '@gnm/shared';
import { acceptRateUpdate, microsToRate, priceVariantForMarket, rateToMicros, resolveMarketPrice, type MarketPricing } from './pricing.js';

const ae: MarketPricing = { code: 'AE', currency: 'AED', baseCurrency: 'AED', base: true, rateMicros: null, markupBasisPoints: 0, roundToMinor: 1 };
const pk: MarketPricing = {
  code: 'PK',
  currency: 'PKR',
  baseCurrency: 'AED',
  base: false,
  rateMicros: 75_812_345, // 1 AED = 75.812345 PKR
  markupBasisPoints: 0,
  roundToMinor: 1000, // Rs 10
};

describe('resolveMarketPrice', () => {
  it('returns the base price unchanged in the base market', () => {
    expect(resolveMarketPrice({ base: { amountMinor: 5900, currency: 'AED' }, market: ae })).toEqual({
      amountMinor: 5900,
      currency: 'AED',
      source: 'BASE',
    });
  });

  it('converts from the base currency with integer math and rounds up to the market step', () => {
    // 59.00 AED * 75.812345 = 4472.928355 PKR -> Rs 4,480
    expect(resolveMarketPrice({ base: { amountMinor: 5900, currency: 'AED' }, market: pk })).toEqual({
      amountMinor: 448_000,
      currency: 'PKR',
      source: 'CONVERTED',
    });
  });

  it('applies the market markup before rounding', () => {
    // 4472.928355 * 1.15 = 5143.87 -> Rs 5,150
    expect(
      resolveMarketPrice({ base: { amountMinor: 5900, currency: 'AED' }, market: { ...pk, markupBasisPoints: 1500 } }),
    ).toEqual({ amountMinor: 515_000, currency: 'PKR', source: 'CONVERTED' });
  });

  it('keeps exact multiples of the rounding step', () => {
    expect(
      resolveMarketPrice({
        base: { amountMinor: 100, currency: 'AED' },
        market: { ...pk, rateMicros: 80_000_000 },
      }),
    ).toEqual({ amountMinor: 8000, currency: 'PKR', source: 'CONVERTED' });
  });

  it('prefers a per-market override over conversion', () => {
    expect(
      resolveMarketPrice({
        base: { amountMinor: 5900, currency: 'AED' },
        override: { amountMinor: 399_900, currency: 'PKR' },
        market: pk,
      }),
    ).toEqual({ amountMinor: 399_900, currency: 'PKR', source: 'OVERRIDE' });
  });

  it('rejects an override in the wrong currency', () => {
    expect(() =>
      resolveMarketPrice({
        base: { amountMinor: 5900, currency: 'AED' },
        override: { amountMinor: 100, currency: 'AED' },
        market: pk,
      }),
    ).toThrow(AppError);
  });

  it('refuses to price a converted market without a rate', () => {
    expect(() =>
      resolveMarketPrice({ base: { amountMinor: 5900, currency: 'AED' }, market: { ...pk, rateMicros: null } }),
    ).toThrow(/rate/i);
  });

  it('refuses a base price that is not in the base currency', () => {
    expect(() =>
      resolveMarketPrice({ base: { amountMinor: 5900, currency: 'PKR' }, market: ae }),
    ).toThrow(AppError);
    expect(() =>
      resolveMarketPrice({ base: { amountMinor: 5900, currency: 'USD' }, market: pk }),
    ).toThrow(AppError);
  });
});

describe('rateToMicros', () => {
  it('parses decimal rates exactly', () => {
    expect(rateToMicros('75.812345')).toBe(75_812_345);
    expect(rateToMicros('76')).toBe(76_000_000);
    expect(rateToMicros('75.8123459')).toBe(75_812_345);
  });

  it('rejects invalid rates', () => {
    expect(() => rateToMicros('0')).toThrow(AppError);
    expect(() => rateToMicros('-3')).toThrow(AppError);
    expect(() => rateToMicros('abc')).toThrow(AppError);
  });
});

describe('priceVariantForMarket', () => {
  const variant = {
    price: { amountMinor: 5900, currency: 'AED' },
    marketPrices: [{ marketCode: 'PK', amountMinor: 399_900, currency: 'PKR' }],
  };

  it('uses the override for its own market only', () => {
    expect(priceVariantForMarket(variant, pk)).toEqual({ amountMinor: 399_900, currency: 'PKR', source: 'OVERRIDE' });
    expect(priceVariantForMarket(variant, ae)).toEqual({ amountMinor: 5900, currency: 'AED', source: 'BASE' });
  });

  it('converts when the variant has no override', () => {
    expect(priceVariantForMarket({ price: variant.price }, pk).source).toBe('CONVERTED');
  });
});

describe('microsToRate', () => {
  it('round-trips with rateToMicros', () => {
    expect(microsToRate(75_812_345)).toBe('75.812345');
    expect(microsToRate(76_000_000)).toBe('76');
    expect(microsToRate(rateToMicros('0.0365'))).toBe('0.0365');
  });
});

describe('acceptRateUpdate', () => {
  it('accepts the first rate and normal moves', () => {
    expect(acceptRateUpdate(null, 75_000_000)).toBe(true);
    expect(acceptRateUpdate(75_000_000, 78_000_000)).toBe(true);
  });

  it('rejects moves larger than the limit in either direction', () => {
    expect(acceptRateUpdate(75_000_000, 95_000_000)).toBe(false);
    expect(acceptRateUpdate(75_000_000, 55_000_000)).toBe(false);
    expect(acceptRateUpdate(75_000_000, 0)).toBe(false);
  });
});
