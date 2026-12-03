import { describe, expect, it } from 'vitest';
import { AppError, assertOrderTransition, orderStatusSchema } from './index.js';

describe('order workflow', () => {
  it('accepts the complete happy path', () => {
    const path = [
      'DRAFT',
      'PENDING_PAYMENT',
      'PAID',
      'CONFIRMED',
      'PREPARING',
      'READY_FOR_DISPATCH',
      'DISPATCHED',
      'DELIVERED',
    ] as const;

    for (let index = 0; index < path.length - 1; index += 1) {
      assertOrderTransition(path[index]!, path[index + 1]!);
    }
  });

  it('rejects skipped or reversed transitions', () => {
    expect(() => assertOrderTransition('DRAFT', 'DELIVERED')).toThrow(AppError);
    expect(() => assertOrderTransition('DELIVERED', 'PREPARING')).toThrow(AppError);
  });

  it('rejects unknown statuses at the validation edge', () => {
    expect(orderStatusSchema.safeParse('SHIPPED_SOMEHOW').success).toBe(false);
  });
});
