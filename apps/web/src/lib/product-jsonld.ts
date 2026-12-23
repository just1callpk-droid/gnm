import type { StorefrontProduct } from './catalog';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://giftsnmoments.com').replace(/\/$/, '');

export const productPath = (slug: string) => `/gift/${slug.replaceAll('--', '/')}`;

const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** schema.org Product + BreadcrumbList for a product page, so search results can show price, stock and stars. */
export function productJsonLd(product: StorefrontProduct, siteUrl = SITE_URL): Array<Record<string, unknown>> {
  const url = `${siteUrl}${productPath(product.slug)}`;
  const images = (product.media ?? []).slice().sort((a, b) => a.position - b.position).map((image) => image.sourceUrl);
  const offers = product.variants.map((variant) => ({
    '@type': 'Offer',
    sku: variant.sku,
    price: (variant.price.amountMinor / 100).toFixed(2),
    priceCurrency: variant.price.currency,
    availability: 'https://schema.org/InStock',
    url,
  }));
  const reviews = product.reviews && product.reviews.count > 0 ? product.reviews : undefined;
  const productLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    url,
    ...(images.length ? { image: images } : {}),
    ...(product.description ? { description: plain(product.description).slice(0, 5000) } : {}),
    ...(product.variants[0] ? { sku: product.variants[0].sku } : {}),
    ...(product.vendor ? { brand: { '@type': 'Brand', name: product.vendor } } : {}),
    ...(product.productType ? { category: product.productType } : {}),
    offers: offers.length === 1 ? offers[0] : offers,
    ...(reviews
      ? {
          aggregateRating: { '@type': 'AggregateRating', ratingValue: reviews.rating.toFixed(1), reviewCount: reviews.count, bestRating: 5, worstRating: 1 },
          review: reviews.items.slice(0, 5).map((review) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: review.author },
            reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5 },
            reviewBody: review.text,
            ...(review.date ? { datePublished: review.date } : {}),
          })),
        }
      : {}),
  };
  const crumbs = [{ name: 'Home', item: `${siteUrl}/` }];
  if (product.productType) crumbs.push({ name: product.productType, item: `${siteUrl}/search?q=${encodeURIComponent(product.productType)}` });
  crumbs.push({ name: product.title, item: url });
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: crumb.item })),
  };
  return [productLd, breadcrumbLd];
}

/** JSON for a `<script type="application/ld+json">`, with `<` escaped so the payload cannot close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
