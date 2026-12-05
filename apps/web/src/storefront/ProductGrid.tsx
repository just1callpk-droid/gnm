import Link from 'next/link';
import type { StorefrontProduct } from '../lib/catalog';
import { t, type Locale } from '../lib/i18n';
import { ProductCard } from './ProductCard';

export function ProductGrid({ products, locale = 'en' }: { products: StorefrontProduct[]; locale?: Locale }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-5 lg:gap-6 w-full">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} priority={index < 4} locale={locale} />
      ))}
    </div>
  );
}

export function Pagination({ basePath, page, pages, query = {}, locale = 'en' }: { basePath: string; page: number; pages: number; query?: Record<string, string> | Array<[string, string]>; locale?: Locale }) {
  const text = t(locale);
  if (pages <= 1) return null;
  const href = (target: number) => {
    const params = new URLSearchParams(query);
    params.delete('page');
    if (target > 1) params.set('page', String(target));
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };
  return (
    <nav className="flex items-center justify-center gap-3 py-8" aria-label="Pagination">
      {page > 1 ? <Link className="rounded-full border border-slate-200 px-4 py-2 font-medium hover:bg-slate-50" href={href(page - 1)}>{text.previous}</Link> : null}
      <span className="text-sm text-slate-500">{text.pageOf(page, pages)}</span>
      {page < pages ? <Link className="rounded-full border border-slate-200 px-4 py-2 font-medium hover:bg-slate-50" href={href(page + 1)}>{text.next}</Link> : null}
    </nav>
  );
}
