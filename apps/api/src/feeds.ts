import { Product } from '@gnm/db';
import { productVariantSchema } from '@gnm/shared';
import type { StorefrontFeedService } from './app.js';

export function createMongoStorefrontFeedService(): StorefrontFeedService {
  return {
    async list(orgId) {
      const products = await Product.find({ orgId, status: 'ACTIVE' })
        .select('title slug description vendor variants media source')
        .sort({ title: 1 })
        .limit(20_000)
        .lean();
      return products.flatMap((product) => {
        const variant = productVariantSchema.safeParse(product.variants[0]);
        if (!variant.success) return [];
        const media = (product.media[0] ?? {}) as { sourceUrl?: string };
        if (!media.sourceUrl) return [];
        return [{
          id: product._id.toString(),
          title: product.title,
          slug: product.slug,
          path: product.source.sourcePath
            ? `/${product.source.sourcePath.replace(/^(?:site|mobile-site|rendered-site|ar-site)\//, '').replace(/\/index\.html$/, '')}`
            : `/gift/${product.slug}`,
          description: product.description,
          availability: 'in_stock' as const,
          priceMinor: variant.data.price.amountMinor,
          currency: variant.data.price.currency,
          imageUrl: media.sourceUrl,
          brand: product.vendor || 'giftsnmoments',
        }];
      });
    },
  };
}
