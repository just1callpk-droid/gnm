import { describe, expect, it } from 'vitest';
import { addMoney, moneySchema, multiplyMoney } from './index.js';

describe('money', () => {
  it('uses integer minor units only', () => {
    expect(moneySchema.safeParse({ amountMinor: 1299, currency: 'AED' }).success).toBe(true);
    expect(moneySchema.safeParse({ amountMinor: 12.99, currency: 'AED' }).success).toBe(false);
  });

  it('does deterministic integer arithmetic', () => {
    expect(multiplyMoney({ amountMinor: 1299, currency: 'AED' }, 3)).toEqual({
      amountMinor: 3897,
      currency: 'AED',
    });
    expect(
      addMoney(
        { amountMinor: 3897, currency: 'AED' },
        { amountMinor: 2500, currency: 'AED' },
      ),
    ).toEqual({ amountMinor: 6397, currency: 'AED' });
  });

  it('refuses cross-currency arithmetic', () => {
    expect(() =>
      addMoney(
        { amountMinor: 100, currency: 'AED' },
        { amountMinor: 100, currency: 'PKR' },
      ),
    ).toThrow('Currencies must match');
  });
});
