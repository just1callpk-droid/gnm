'use client';

import { type MarketPricing, rateToMicros, resolveMarketPrice } from '@gnm/commerce/pricing';
import { type FormEvent, useEffect, useMemo, useState } from 'react';

/** Pricing market as returned by GET /admin/pricing/markets. */
export type PricingMarket = {
  code: string;
  name: string;
  currency: string;
  baseCurrency: string;
  base: boolean;
  active: boolean;
  rateMode: 'AUTO' | 'MANUAL';
  rate: string | null;
  rateSource: string | null;
  rateUpdatedAt: string | null;
  markupBasisPoints: number;
  roundToMinor: number;
  platformFeeMinor: number;
};

type MarketPrice = { marketCode: string; amountMinor: number; currency: string };
type PricedVariant = {
  sku: string;
  title: string;
  price: { amountMinor: number; currency: string };
  marketPrices?: MarketPrice[];
  [key: string]: unknown;
};
export type PricedProduct = { id: string; title: string; slug: string; variants: PricedVariant[] };

type Request = <T>(path: string, method?: string, body?: unknown) => Promise<T>;

/** "4450" or "4450.50" -> 445000 minor units; null when invalid. Integer math only. */
function toMinor(value: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim().replaceAll(',', ''));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function fromMinor(amountMinor: number): string {
  const major = Math.trunc(amountMinor / 100);
  const minor = amountMinor % 100;
  return minor ? `${major}.${String(minor).padStart(2, '0')}` : String(major);
}

function money(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat(currency === 'PKR' ? 'en-PK' : 'en-AE', {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 ? 2 : 0,
  }).format(amountMinor / 100);
}

function toPricing(market: PricingMarket): MarketPricing | null {
  if (!market.base && !market.rate) return null;
  return {
    code: market.code,
    currency: market.currency,
    baseCurrency: market.baseCurrency,
    base: market.base,
    rateMicros: market.base ? null : rateToMicros(market.rate!),
    markupBasisPoints: market.markupBasisPoints,
    roundToMinor: market.roundToMinor,
  };
}

function autoPrice(variant: PricedVariant, market: PricingMarket): string {
  const pricing = toPricing(market);
  if (!pricing) return 'No rate yet';
  try {
    const price = resolveMarketPrice({ base: variant.price, market: pricing });
    return money(price.amountMinor, price.currency);
  } catch {
    return '—';
  }
}

export function PricingSection({
  request,
  products,
  canManagePricing,
  onSaved,
  onError,
}: {
  request: Request;
  products: PricedProduct[];
  canManagePricing: boolean;
  onSaved: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [markets, setMarkets] = useState<PricingMarket[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [productId, setProductId] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  async function loadMarkets(): Promise<void> {
    try {
      setMarkets(await request<PricingMarket[]>('/admin/pricing/markets'));
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Unable to load pricing markets');
    }
  }

  useEffect(() => {
    void loadMarkets();
    // Load once when the section opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const converted = markets.filter((market) => !market.base && market.active);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length < 2) return [];
    return products
      .filter((product) => product.title.toLowerCase().includes(needle) || product.slug.includes(needle) || product.variants.some((variant) => variant.sku.toLowerCase() === needle))
      .slice(0, 12);
  }, [products, query]);
  const product = products.find((item) => item.id === productId);

  function selectProduct(next: PricedProduct): void {
    setProductId(next.id);
    const values: Record<string, string> = {};
    for (const variant of next.variants) {
      for (const price of variant.marketPrices ?? []) values[`${variant.sku}|${price.marketCode}`] = fromMinor(price.amountMinor);
    }
    setOverrides(values);
  }

  async function saveMarket(event: FormEvent<HTMLFormElement>, market: PricingMarket): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const platformFeeMinor = toMinor(String(form.get('platformFee') ?? '0') || '0');
    if (platformFeeMinor === null) return onError('Platform fee must be an amount such as 0 or 9.');
    let conversion: Record<string, unknown> = {};
    if (!market.base) {
      const rateMode = form.get('rateMode') === 'MANUAL' ? 'MANUAL' : 'AUTO';
      const manualRate = String(form.get('manualRate') ?? '').trim();
      const markup = String(form.get('markup') ?? '0').trim();
      const rounding = toMinor(String(form.get('rounding') ?? '1'));
      const markupMatch = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(markup);
      if (!markupMatch) return onError('Markup must be a percentage such as 0, 5 or 12.5.');
      if (!rounding || rounding < 1) return onError('Rounding must be at least 0.01.');
      if (rateMode === 'MANUAL' && !/^\d{1,9}(\.\d{1,12})?$/.test(manualRate)) return onError('Enter the manual rate, for example 75.80.');
      const markupBasisPoints = Number(markupMatch[1]) * 100 + Number((markupMatch[2] ?? '').padEnd(2, '0'));
      conversion = { rateMode, ...(rateMode === 'MANUAL' ? { manualRate } : {}), markupBasisPoints, roundToMinor: rounding };
    }
    setBusy(true);
    try {
      await request(`/admin/pricing/markets/${encodeURIComponent(market.code)}`, 'PATCH', { ...conversion, platformFeeMinor });
      setEditing(null);
      await loadMarkets();
      await onSaved(`${market.name} pricing updated. Storefront prices follow within a few minutes.`);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Unable to update market');
    } finally {
      setBusy(false);
    }
  }

  async function saveOverrides(): Promise<void> {
    if (!product) return;
    const variants: PricedVariant[] = [];
    for (const variant of product.variants) {
      const marketPrices: MarketPrice[] = [];
      for (const market of converted) {
        const raw = overrides[`${variant.sku}|${market.code}`]?.trim();
        if (!raw) continue;
        const amountMinor = toMinor(raw);
        if (amountMinor === null || amountMinor <= 0) return onError(`Enter a valid ${market.currency} price for ${variant.title}.`);
        marketPrices.push({ marketCode: market.code, amountMinor, currency: market.currency });
      }
      // Keep overrides for markets that are not shown (inactive), drop the edited ones.
      const kept = (variant.marketPrices ?? [])
        .filter((price) => !converted.some((market) => market.code === price.marketCode))
        .map(({ marketCode, amountMinor, currency }) => ({ marketCode, amountMinor, currency }));
      const { marketPrices: _previous, _id: _subdocumentId, ...rest } = variant;
      variants.push({ ...rest, marketPrices: [...kept, ...marketPrices] });
    }
    setBusy(true);
    try {
      await request(`/products/${encodeURIComponent(product.id)}`, 'PATCH', { variants });
      await onSaved(`Prices saved for ${product.title}.`);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Unable to save prices');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-two-column">
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <h2>Country markets</h2>
            <p>Products are priced once in {markets.find((market) => market.base)?.currency ?? 'the base currency'}. Other markets convert at the rate below, add the markup and round up.</p>
          </div>
          <button className="secondary-button" disabled={busy} onClick={() => void loadMarkets()} type="button">Refresh</button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Market</th><th>Rate</th><th>Markup</th><th>Round up to</th><th>Platform fee</th><th /></tr></thead>
            <tbody>
              {markets.map((market) => (
                <tr key={market.code}>
                  <td><strong>{market.name}</strong><small>{market.code} · {market.currency}{market.active ? '' : ' · inactive'}</small></td>
                  <td>
                    {market.base ? 'Base currency' : market.rate ? `1 ${market.baseCurrency} = ${Number(market.rate).toFixed(2)} ${market.currency}` : 'Not set'}
                    {!market.base ? <small>{market.rateMode === 'AUTO' ? `Auto (${market.rateSource ?? 'pending'})` : 'Manual'}{market.rateUpdatedAt ? ` · ${new Date(market.rateUpdatedAt).toLocaleString('en-PK')}` : ''}</small> : null}
                  </td>
                  <td>{market.base ? '—' : `${(market.markupBasisPoints / 100).toFixed(2).replace(/\.00$/, '')}%`}</td>
                  <td>{market.base ? '—' : money(market.roundToMinor, market.currency)}</td>
                  <td>{market.platformFeeMinor ? money(market.platformFeeMinor, market.currency) : 'None'}</td>
                  <td>{canManagePricing ? <button className="text-button" onClick={() => setEditing(editing === market.code ? null : market.code)} type="button">{editing === market.code ? 'Close' : 'Edit'}</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {markets.filter((market) => market.code === editing).map((market) => (
          <form className="admin-product-form admin-panel-spaced" key={market.code} onSubmit={(event) => void saveMarket(event, market)}>
            <label className="admin-field">Platform fee ({market.currency}) <span className="admin-field-note">Added to every order in {market.name}; 0 for none</span>
              <input defaultValue={fromMinor(market.platformFeeMinor ?? 0)} inputMode="decimal" name="platformFee" />
            </label>
            {market.base ? null : <>
            <div className="admin-form-row">
              <label className="admin-field">Exchange rate
                <select defaultValue={market.rateMode} name="rateMode">
                  <option value="AUTO">Automatic (updated every 6 hours)</option>
                  <option value="MANUAL">Fixed rate I set</option>
                </select>
              </label>
              <label className="admin-field">Fixed rate <span className="admin-field-note">{market.currency} per 1 {market.baseCurrency}, used when fixed</span>
                <input defaultValue={market.rate ?? ''} inputMode="decimal" name="manualRate" />
              </label>
            </div>
            <div className="admin-form-row">
              <label className="admin-field">Markup % <span className="admin-field-note">Added on top of the converted price</span>
                <input defaultValue={String(market.markupBasisPoints / 100)} inputMode="decimal" name="markup" />
              </label>
              <label className="admin-field">Round up to ({market.currency})
                <input defaultValue={fromMinor(market.roundToMinor)} inputMode="decimal" name="rounding" />
              </label>
            </div>
            </>}
            <button className="primary-button full" disabled={busy} type="submit">Save {market.name}</button>
          </form>
        ))}
      </section>

      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <h2>Product prices by country</h2>
            <p>Leave a price empty to use the automatic price. A set price overrides the conversion for that market only.</p>
          </div>
        </div>
        <label className="admin-field">Find product <span className="admin-field-note">Name, URL handle or exact SKU</span>
          <input onChange={(event) => setQuery(event.target.value)} placeholder="e.g. red roses" value={query} />
        </label>
        {matches.length ? (
          <ul className="admin-pick-list">
            {matches.map((match) => (
              <li key={match.id}>
                <button className={match.id === productId ? 'text-button active' : 'text-button'} onClick={() => selectProduct(match)} title={match.slug} type="button">{match.title}{match.slug.includes('--') ? ` (${match.slug.split('--')[0]})` : ''}</button>
              </li>
            ))}
          </ul>
        ) : null}
        {product ? (
          <div className="admin-panel-spaced">
            <h3 className="admin-subheading">{product.title}</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Variant</th>
                    <th>Base price</th>
                    {converted.map((market) => <th key={market.code}>{market.name} ({market.currency})</th>)}
                  </tr>
                </thead>
                <tbody>
                  {product.variants.map((variant) => (
                    <tr key={variant.sku}>
                      <td><strong>{variant.title}</strong><small>{variant.sku}</small></td>
                      <td>{money(variant.price.amountMinor, variant.price.currency)}</td>
                      {converted.map((market) => (
                        <td key={market.code}>
                          <input
                            aria-label={`${market.currency} price for ${variant.title}`}
                            className="admin-inline-input"
                            disabled={!canManagePricing}
                            inputMode="decimal"
                            onChange={(event) => setOverrides((current) => ({ ...current, [`${variant.sku}|${market.code}`]: event.target.value }))}
                            placeholder={autoPrice(variant, market)}
                            value={overrides[`${variant.sku}|${market.code}`] ?? ''}
                          />
                          <small>Auto: {autoPrice(variant, market)}</small>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canManagePricing ? (
              <button className="primary-button full admin-panel-spaced" disabled={busy} onClick={() => void saveOverrides()} type="button">Save prices</button>
            ) : (
              <p className="admin-empty">You need the pricing permission to change country prices.</p>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
