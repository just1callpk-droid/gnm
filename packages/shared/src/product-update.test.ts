import { describe, expect, it } from 'vitest';
import { productUpdateSchema } from './index.js';

describe('productUpdateSchema', () => {
  it('keeps omitted fields omitted instead of filling in create defaults', () => {
    expect(productUpdateSchema.parse({ status: 'ACTIVE' })).toEqual({ status: 'ACTIVE' });
    expect(productUpdateSchema.parse({ title: ' Roses ' })).toEqual({ title: 'Roses' });
  });

  it('still validates and normalizes provided fields', () => {
    expect(() => productUpdateSchema.parse({ status: 'LIVE' })).toThrow();
    expect(productUpdateSchema.parse({ tags: [] })).toEqual({ tags: [] });
    const parsed = productUpdateSchema.parse({
      variants: [{ sku: 'A', title: 'Default', price: { amountMinor: 100, currency: 'AED' } }],
    });
    expect(parsed.variants?.[0]?.marketPrices).toEqual([]);
  });

  it('keeps the storage key and origin of product images', () => {
    const media = [{ sourceUrl: 'https://cdn.example/a.jpg', storageKey: 'orgs/o/products/a.jpg', originUrl: 'https://old.example/a.jpg', alt: 'A', position: 0 }];
    expect(productUpdateSchema.parse({ media }).media).toEqual(media);
  });
});
