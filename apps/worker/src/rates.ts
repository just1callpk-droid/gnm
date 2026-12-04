import { acceptRateUpdate, rateToMicros } from '@gnm/commerce';
import { PricingMarket, type StoredPricingMarket } from '@gnm/db';
import type { ExchangeRateSnapshot } from '@gnm/integrations';

type MarketRateState = Pick<StoredPricingMarket, 'code' | 'currency' | 'baseCurrency' | 'base' | 'active' | 'rateMode' | 'rateMicros'>;

export type RatePlan =
  | { code: string; action: 'update'; rateMicros: number }
  | { code: string; action: 'skip'; reason: 'RATE_MISSING' | 'RATE_CHANGE_TOO_LARGE' };

/** Decides the new rate for each automatic, active, converted market. Assumes `snapshot` is for the markets' base currency. */
export function planRateUpdates(markets: ReadonlyArray<MarketRateState>, snapshot: ExchangeRateSnapshot): RatePlan[] {
  const plans: RatePlan[] = [];
  for (const market of markets) {
    if (market.base || !market.active || market.rateMode !== 'AUTO') continue;
    const rate = snapshot.rates[market.currency];
    if (!rate) {
      plans.push({ code: market.code, action: 'skip', reason: 'RATE_MISSING' });
      continue;
    }
    const rateMicros = rateToMicros(rate);
    plans.push(
      acceptRateUpdate(market.rateMicros, rateMicros)
        ? { code: market.code, action: 'update', rateMicros }
        : { code: market.code, action: 'skip', reason: 'RATE_CHANGE_TOO_LARGE' },
    );
  }
  return plans;
}

/** Refreshes automatic market rates for one organization. Returns the plan that was applied. */
export async function refreshExchangeRates(
  orgId: string,
  fetchRates: (base: string) => Promise<ExchangeRateSnapshot>,
): Promise<RatePlan[]> {
  const markets = await PricingMarket.find({ orgId, active: true, base: false, rateMode: 'AUTO' }).lean();
  const bases = [...new Set(markets.map((market) => market.baseCurrency))];
  const plans: RatePlan[] = [];
  for (const base of bases) {
    const snapshot = await fetchRates(base);
    const planned = planRateUpdates(markets.filter((market) => market.baseCurrency === base), snapshot);
    const now = new Date();
    await Promise.all(
      planned
        .filter((plan): plan is Extract<RatePlan, { action: 'update' }> => plan.action === 'update')
        .map((plan) =>
          PricingMarket.updateOne(
            { orgId, code: plan.code, rateMode: 'AUTO' },
            { $set: { rateMicros: plan.rateMicros, rateSource: snapshot.source, rateUpdatedAt: now } },
          ),
        ),
    );
    plans.push(...planned);
  }
  return plans;
}
