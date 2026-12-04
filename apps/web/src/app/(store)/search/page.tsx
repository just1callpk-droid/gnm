import type { Metadata } from 'next';
import { listProducts } from '../../../lib/catalog';
import { currentMarket } from '../../../lib/market-server';
import { ProductGrid } from '../../../storefront/ProductGrid';

export const metadata: Metadata = { title: 'Search | giftsnmoments', robots: { index: false } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const query = ((await searchParams).q ?? '').trim().slice(0, 100);
  const products = query ? await listProducts(await currentMarket(), 48, { query }).catch(() => []) : [];
  return (
    <div className="w-full bg-white px-4 lg:px-10 max-w-480 mx-auto pb-10">
      <h1 className="pt-6 pb-4 font-semibold text-slate-900 text-[1.375rem] md:text-[1.75rem]">
        {query ? `Results for “${query}”` : 'Search'}
      </h1>
      {query && products.length === 0 ? <p className="py-12 text-center text-slate-500">No products matched your search.</p> : null}
      <ProductGrid products={products} />
    </div>
  );
}
