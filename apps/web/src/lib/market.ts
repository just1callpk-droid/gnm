/** Storefront markets. Prices are computed by the API's pricing engine; this only picks one. */
export const MARKETS = {
  PK: { code: 'PK', currency: 'PKR', label: 'Pakistan', city: 'Pakistan', locale: 'en-PK', flag: '🇵🇰' },
  AE: { code: 'AE', currency: 'AED', label: 'United Arab Emirates', city: 'UAE', locale: 'en-AE', flag: '🇦🇪' },
} as const;

export type MarketCode = keyof typeof MARKETS;
export type Market = (typeof MARKETS)[MarketCode];

export const MARKET_COOKIE = 'gnm_market';
export const DEFAULT_MARKET: MarketCode = 'PK';

export function parseMarket(value: string | undefined | null): Market {
  return value && value in MARKETS ? MARKETS[value as MarketCode] : MARKETS[DEFAULT_MARKET];
}

/** Formats integer minor units the way the storefront shows prices: "AED 249", "Rs 4,450". */
export function formatPrice(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  const digits = Number.isInteger(major) ? 0 : 2;
  const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(major);
  return currency === 'PKR' ? `Rs ${amount}` : `${currency} ${amount}`;
}
