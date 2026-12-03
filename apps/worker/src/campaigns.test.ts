import { describe, expect, it } from 'vitest';
import { matchesSegment } from './campaigns.js';

const customer = {
  _id: 'customer_1',
  email: 'hello@example.com',
  status: 'ACTIVE' as const,
  marketingConsent: true,
  addresses: [{ country: 'AE', city: 'Dubai' }],
};

describe('campaign segments', () => {
  it('matches supported customer rules using all-rule semantics', () => {
    expect(matchesSegment(customer, [
      { field: 'country', operator: 'equals', value: 'ae' },
      { field: 'email', operator: 'contains', value: '@example.com' },
    ])).toBe(true);
    expect(matchesSegment(customer, [
      { field: 'city', operator: 'not_equals', value: 'Dubai' },
    ])).toBe(false);
  });

  it('fails closed for unknown fields or operators', () => {
    expect(matchesSegment(customer, [{ field: 'spend', operator: 'greater_than', value: '100' }])).toBe(false);
  });
});
