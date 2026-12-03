import { ContentPage, Product, Redirect } from '@gnm/db';
import type { StorefrontSeoService } from './app.js';

export function createMongoStorefrontSeoService(): StorefrontSeoService {
  return {
    async sitemap(orgId) {
      const [products, pages] = await Promise.all([
        Product.find({ orgId, status: 'ACTIVE' }).select('slug source updatedAt').sort({ slug: 1 }).lean(),
        ContentPage.find({ orgId, status: 'PUBLISHED' }).select('slug locale updatedAt').sort({ slug: 1 }).lean(),
      ]);
      return [
        { path: '/' },
        { path: '/cart' },
        ...products.map((product) => ({
          path: product.source.sourcePath
            ? `/${product.source.sourcePath.replace(/^(?:site|mobile-site|rendered-site|ar-site)\//, '').replace(/\/index\.html$/, '')}`
            : `/gift/${product.slug}`,
        })),
        ...pages.map((page) => ({
          path: page.locale.toLowerCase().startsWith('ar') ? `/ar/${page.slug}` : `/${page.slug}`,
          ...(page.updatedAt ? { updatedAt: page.updatedAt.toISOString() } : {}),
        })),
      ];
    },

    async resolveRedirect(orgId, path) {
      const redirect = await Redirect.findOne({ orgId, fromPath: path, active: true }).lean();
      return redirect ? { toPath: redirect.toPath, statusCode: redirect.statusCode } : null;
    },
  };
}
