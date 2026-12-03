import { describe, expect, it } from 'vitest';
import { AppError } from '@gnm/shared';
import { assertTenantFilter, buildScopedStoreFilter } from './index.js';

describe('tenant filtering', () => {
  it('rejects tenant queries without orgId', () => {
    expect(() => assertTenantFilter({ status: 'ACTIVE' })).toThrow(AppError);
  });

  it('accepts direct and nested orgId filters', () => {
    expect(() => assertTenantFilter({ orgId: 'org_a' })).not.toThrow();
    expect(() => assertTenantFilter({ $and: [{ orgId: 'org_a' }, { status: 'ACTIVE' }] })).not.toThrow();
  });

  it('limits store filters to actor scope', () => {
    expect(buildScopedStoreFilter('org_a', { all: false, storeIds: ['store_1'] })).toEqual({
      orgId: 'org_a',
      storeId: { $in: ['store_1'] },
    });
    expect(buildScopedStoreFilter('org_a', { all: true, storeIds: [] })).toEqual({ orgId: 'org_a' });
  });
});
