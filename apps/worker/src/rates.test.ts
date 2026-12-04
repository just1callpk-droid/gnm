import { describe, expect, it } from 'vitest';
import { planRateUpdates } from './rates.js';

const pk = { code: 'PK', currency: 'PKR', baseCurrency: 'AED', base: false, active: true, rateMode: 'AUTO' as const, rateMicros: 75_000_000 };

describe('planRateUpdates', () => {
  it('updates automatic markets from the snapshot', () => {
    expect(planRateUpdates([pk], { source: 'feed', rates: { PKR: '76.250000' } })).toEqual([
      { code: 'PK', action: 'update', rateMicros: 76_250_000 },
    ]);
  });

  it('leaves base, manual and inactive markets alone', () => {
    expect(
      planRateUpdates(
        [
          { ...pk, code: 'AE', currency: 'AED', base: true },
          { ...pk, code: 'P2', rateMode: 'MANUAL' },
          { ...pk, code: 'P3', active: false },
        ],
        { source: 'feed', rates: { PKR: '76', AED: '1' } },
      ),
    ).toEqual([]);
  });

  it('skips a missing currency or an implausible jump', () => {
    expect(planRateUpdates([pk], { source: 'feed', rates: {} })).toEqual([
      { code: 'PK', action: 'skip', reason: 'RATE_MISSING' },
    ]);
    expect(planRateUpdates([pk], { source: 'feed', rates: { PKR: '150' } })).toEqual([
      { code: 'PK', action: 'skip', reason: 'RATE_CHANGE_TOO_LARGE' },
    ]);
  });
});
