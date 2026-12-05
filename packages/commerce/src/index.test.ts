import { describe, expect, it } from 'vitest';
import { AppError } from '@gnm/shared';
import { calculateCheckout, quoteDelivery, reserveInventory } from './index.js';

describe('checkout totals', () => {
  it('calculates totals only in integer minor units', () => {
    expect(
      calculateCheckout({
        currency: 'AED',
        lines: [
          { sku: 'ROSE-1', quantity: 2, unitPriceMinor: 12900 },
          { sku: 'CAKE-1', quantity: 1, unitPriceMinor: 7550 },
        ],
        discountMinor: 2500,
        deliveryMinor: 1900,
        taxRateBasisPoints: 500,
      }),
    ).toEqual({
      currency: 'AED',
      subtotalMinor: 33350,
      discountMinor: 2500,
      deliveryMinor: 1900,
      platformFeeMinor: 0,
      taxableMinor: 32750,
      taxMinor: 1638,
      totalMinor: 34388,
      lines: [
        { sku: 'ROSE-1', quantity: 2, unitPriceMinor: 12900, totalMinor: 25800 },
        { sku: 'CAKE-1', quantity: 1, unitPriceMinor: 7550, totalMinor: 7550 },
      ],
    });
  });

  it('rejects discounts larger than merchandise subtotal', () => {
    expect(() =>
      calculateCheckout({
        currency: 'AED',
        lines: [{ sku: 'ROSE-1', quantity: 1, unitPriceMinor: 1000 }],
        discountMinor: 2000,
        deliveryMinor: 0,
        taxRateBasisPoints: 0,
      }),
    ).toThrow(AppError);
  });
});

describe('platform fee', () => {
  it('adds the platform fee to the taxable amount and the total', () => {
    const totals = calculateCheckout({
      currency: 'AED',
      lines: [{ sku: 'ROSE-1', quantity: 1, unitPriceMinor: 10000 }],
      discountMinor: 0,
      deliveryMinor: 3900,
      platformFeeMinor: 900,
      taxRateBasisPoints: 500,
    });
    expect(totals.platformFeeMinor).toBe(900);
    expect(totals.taxableMinor).toBe(14800);
    expect(totals.taxMinor).toBe(740);
    expect(totals.totalMinor).toBe(15540);
  });

  it('defaults the platform fee to zero', () => {
    const totals = calculateCheckout({
      currency: 'AED',
      lines: [{ sku: 'ROSE-1', quantity: 1, unitPriceMinor: 1000 }],
      discountMinor: 0,
      deliveryMinor: 0,
      taxRateBasisPoints: 0,
    });
    expect(totals.platformFeeMinor).toBe(0);
    expect(totals.totalMinor).toBe(1000);
  });
});

describe('delivery and inventory', () => {
  it('quotes same-day delivery only before cutoff and with capacity', () => {
    const quote = quoteDelivery({
      now: new Date('2026-12-02T08:00:00.000Z'),
      timezoneOffsetMinutes: 240,
      cutoffLocalHour: 16,
      capacityRemaining: 2,
      baseChargeMinor: 2500,
      sameDaySurchargeMinor: 1500,
      freeDeliveryAboveMinor: 40000,
      subtotalMinor: 25000,
      currency: 'AED',
    });
    expect(quote.sameDayAvailable).toBe(true);
    expect(quote.chargeMinor).toBe(4000);
  });

  it('reserves available inventory and rejects overselling', () => {
    expect(reserveInventory({ onHand: 10, reserved: 3 }, 4)).toEqual({ onHand: 10, reserved: 7 });
    expect(() => reserveInventory({ onHand: 10, reserved: 8 }, 3)).toThrow('Insufficient stock');
  });
});
