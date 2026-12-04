import { listProducts } from '../../lib/catalog';
import { t, type Locale } from '../../lib/i18n';
import { currentMarket } from '../../lib/market-server';
import { ProductGrid } from '../ProductGrid';

export async function SearchView({ query, locale }: { query: string; locale: Locale }) {
  const text = t(locale);
  const products = query ? await listProducts(await currentMarket(), 48, { query }, locale).catch(() => []) : [];
  return (
    <div className="w-full bg-white px-4 lg:px-10 max-w-480 mx-auto pb-10">
      <h1 className="pt-6 pb-4 font-semibold text-slate-900 text-[1.375rem] md:text-[1.75rem]">
        {query ? text.resultsFor(query) : text.search}
      </h1>
      {query && products.length === 0 ? <p className="py-12 text-center text-slate-500">{text.noResults}</p> : null}
      <ProductGrid products={products} locale={locale} />
    </div>
  );
}
