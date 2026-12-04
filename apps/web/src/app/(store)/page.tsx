import { productSlugFromPath } from '@gnm/shared';
import { productsByPaths } from '../../lib/catalog';
import { currentMarket } from '../../lib/market-server';
import { homeSections } from '../../storefront/generated/home';
import { CapturedHtml } from '../../storefront/html';
import { ProductCard } from '../../storefront/ProductCard';
import { ProductRail } from '../../storefront/ProductRail';

export const revalidate = 300;

export default async function HomePage() {
  const market = await currentMarket();
  // One API call per rail; each fetches every tab's products at once.
  const rails = await Promise.all(
    homeSections.map(async (section) => {
      if (section.kind !== 'rail') return null;
      const products = await productsByPaths(market, section.tabs.flatMap((tab) => tab.products)).catch(() => []);
      const bySlug = new Map(products.map((product) => [product.slug, product]));
      return section.tabs.map((tab) => ({
        label: tab.label,
        icon: tab.icon,
        viewAll: tab.viewAll,
        cards: tab.products
          .map((path) => bySlug.get(productSlugFromPath(path)))
          .filter((product): product is NonNullable<typeof product> => Boolean(product))
          .map((product) => <ProductCard key={product.id} product={product} />),
      }));
    }),
  );
  return (
    <div className="w-full bg-white max-w-480 mx-auto">
      {homeSections.map((section, index) =>
        section.kind === 'html' ? (
          section.mobileHtml ? (
            <div key={index}>
              <div className="hidden lg:block"><CapturedHtml html={section.html} /></div>
              <div className="lg:hidden"><CapturedHtml html={section.mobileHtml} /></div>
            </div>
          ) : (
            <CapturedHtml key={index} html={section.html} />
          )
        ) : (
          <ProductRail key={index} title={section.title} background={section.background} tabs={rails[index] ?? []} />
        ),
      )}
    </div>
  );
}
