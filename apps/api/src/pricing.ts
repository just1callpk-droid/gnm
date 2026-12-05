import { microsToRate, rateToMicros } from '@gnm/commerce';
import { AuditEvent, PricingMarket, type StoredPricingMarket } from '@gnm/db';
import { AppError, requirePermission, type Actor, type PricingMarketUpdate } from '@gnm/shared';

export interface PricingMarketView {
  code: string;
  name: string;
  currency: string;
  baseCurrency: string;
  base: boolean;
  active: boolean;
  rateMode: 'AUTO' | 'MANUAL';
  /** Units of `currency` per 1 `baseCurrency`, as a decimal string; null until first set. */
  rate: string | null;
  rateSource: string | null;
  rateUpdatedAt: string | null;
  markupBasisPoints: number;
  roundToMinor: number;
  platformFeeMinor: number;
}

export interface AdminPricingService {
  list(orgId: string, actor: Actor): Promise<PricingMarketView[]>;
  update(orgId: string, actor: Actor, code: string, input: PricingMarketUpdate): Promise<PricingMarketView>;
}

export function toPricingMarketView(market: StoredPricingMarket): PricingMarketView {
  return {
    code: market.code,
    name: market.name,
    currency: market.currency,
    baseCurrency: market.baseCurrency,
    base: market.base,
    active: market.active,
    rateMode: market.rateMode,
    rate: market.rateMicros === null ? null : microsToRate(market.rateMicros),
    rateSource: market.rateSource,
    rateUpdatedAt: market.rateUpdatedAt ? market.rateUpdatedAt.toISOString() : null,
    markupBasisPoints: market.markupBasisPoints,
    roundToMinor: market.roundToMinor,
    platformFeeMinor: market.platformFeeMinor ?? 0,
  };
}

export function createMongoAdminPricingService(): AdminPricingService {
  return {
    async list(orgId, actor) {
      requirePermission(actor, 'pricing.manage');
      const markets = await PricingMarket.find({ orgId }).sort({ base: -1, code: 1 }).lean();
      return markets.map(toPricingMarketView);
    },

    async update(orgId, actor, code, input) {
      requirePermission(actor, 'pricing.manage');
      const market = await PricingMarket.findOne({ orgId, code }).lean();
      if (!market) throw new AppError('NOT_FOUND', 404, 'Market not found');
      if (market.base && (input.rateMode || input.manualRate || input.markupBasisPoints)) {
        throw new AppError('BASE_MARKET_NOT_CONVERTED', 409, 'The base market uses product prices directly');
      }
      const rateMode = input.rateMode ?? market.rateMode;
      const set: Record<string, unknown> = {};
      if (input.name !== undefined) set.name = input.name;
      if (input.active !== undefined) set.active = input.active;
      if (input.markupBasisPoints !== undefined) set.markupBasisPoints = input.markupBasisPoints;
      if (input.roundToMinor !== undefined) set.roundToMinor = input.roundToMinor;
      if (input.platformFeeMinor !== undefined) set.platformFeeMinor = input.platformFeeMinor;
      if (input.rateMode !== undefined) set.rateMode = input.rateMode;
      if (input.manualRate !== undefined) {
        if (rateMode !== 'MANUAL') {
          throw new AppError('RATE_MODE_AUTO', 409, 'Switch the market to MANUAL before setting a rate');
        }
        set.rateMicros = rateToMicros(input.manualRate);
        set.rateSource = 'manual';
        set.rateUpdatedAt = new Date();
      } else if (!market.base && rateMode === 'MANUAL' && market.rateMicros === null) {
        throw new AppError('MANUAL_RATE_REQUIRED', 400, 'A manual rate is required');
      }
      const [updated] = await Promise.all([
        PricingMarket.findOneAndUpdate({ orgId, code }, { $set: set }, { new: true }).lean(),
        AuditEvent.create({
          orgId,
          actorUserId: actor.userId,
          action: 'pricing.market.update',
          resourceType: 'PricingMarket',
          resourceId: code,
        }),
      ]);
      if (!updated) throw new AppError('NOT_FOUND', 404, 'Market not found');
      return toPricingMarketView(updated);
    },
  };
}
