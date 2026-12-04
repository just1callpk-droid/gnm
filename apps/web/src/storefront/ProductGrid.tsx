import Link from 'next/link';
import type { StorefrontProduct } from '../lib/catalog';
import { ProductCard } from './ProductCard';

export function ProductGrid({ products }: { products: StorefrontProduct[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-5 lg:gap-6 w-full">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} priority={index < 4} />
      ))}
    </div>
  );
}

export function Pagination({ basePath, page, pages, query = {} }: { basePath: string; page: number; pages: number; query?: Record<string, string> }) {
  if (pages <= 1) return null;
  const href = (target: number) => {
    const params = new URLSearchParams({ ...query, ...(target > 1 ? { page: String(target) } : {}) });
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };
  return (
    <nav className="flex items-center justify-center gap-3 py-8" aria-label="Pagination">
      {page > 1 ? <Link className="rounded-full border border-slate-200 px-4 py-2 font-medium hover:bg-slate-50" href={href(page - 1)}>Previous</Link> : null}
      <span className="text-sm text-slate-500">Page {page} of {pages}</span>
      {page < pages ? <Link className="rounded-full border border-slate-200 px-4 py-2 font-medium hover:bg-slate-50" href={href(page + 1)}>Next</Link> : null}
    </nav>
  );
}
