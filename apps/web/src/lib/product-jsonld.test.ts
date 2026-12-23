import { describe, expect, it } from 'vitest';
import type { StorefrontProduct } from './catalog';
import { jsonLdScript, productJsonLd } from './product-jsonld';

const product: StorefrontProduct = {
  id: 'p1',
  title: 'Red Roses Bouquet',
  slug: 'flowers--red-roses',
  description: '<p>Twelve <b>red</b> roses&nbsp;wrapped</p>',
  productType: 'Flowers',
  vendor: 'GNM',
  variants: [{ sku: 'RR-12', title: 'Default', price: { amountMinor: 449_900, currency: 'PKR' } }],
  media: [
    { sourceUrl: 'https://cdn/b.jpg', alt: '', position: 2 },
    { sourceUrl: 'https://cdn/a.jpg', alt: '', position: 1 },
  ],
  reviews: { rating: 4.66, count: 12, items: [{ author: 'Ali', rating: 5, text: 'Lovely', date: '2026-12-01' }] },
};

describe('productJsonLd', () => {
  const [ld, crumbs] = productJsonLd(product, 'https://shop.test');

  it('describes the product with its offer, images in order and plain-text description', () => {
    expect(ld).toMatchObject({
      '@type': 'Product',
      name: 'Red Roses Bouquet',
      url: 'https://shop.test/gift/flowers/red-roses',
      image: ['https://cdn/a.jpg', 'https://cdn/b.jpg'],
      description: 'Twelve red roses wrapped',
      sku: 'RR-12',
      brand: { '@type': 'Brand', name: 'GNM' },
      offers: { '@type': 'Offer', price: '4499.00', priceCurrency: 'PKR', sku: 'RR-12' },
      aggregateRating: { ratingValue: '4.7', reviewCount: 12 },
    });
  });

  it('lists every variant as an offer when there are several', () => {
    const [multi] = productJsonLd({ ...product, variants: [...product.variants, { sku: 'RR-24', title: '24', price: { amountMinor: 799_900, currency: 'PKR' } }] }, 'https://shop.test');
    expect(multi!.offers).toHaveLength(2);
  });

  it('leaves out ratings when there are no reviews', () => {
    const [bare] = productJsonLd({ ...product, reviews: { rating: 0, count: 0, items: [] } }, 'https://shop.test');
    expect(bare).not.toHaveProperty('aggregateRating');
  });

  it('builds a breadcrumb trail ending at the product', () => {
    expect((crumbs!.itemListElement as Array<{ name: string; position: number }>).map((item) => item.name)).toEqual(['Home', 'Flowers', 'Red Roses Bouquet']);
  });

  it('escapes < so the JSON cannot close its script tag', () => {
    expect(jsonLdScript({ name: '</script><script>alert(1)' })).not.toContain('<');
  });
});
