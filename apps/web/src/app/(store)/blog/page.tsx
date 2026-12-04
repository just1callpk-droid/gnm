import type { Metadata } from 'next';
import Link from 'next/link';
import { listContentPages } from '../../../lib/content';
import { Pagination } from '../../../storefront/ProductGrid';

const PAGE_SIZE = 24;

export const metadata: Metadata = {
  title: 'Blog | giftsnmoments',
  description: 'Gift ideas, flower meanings, celebration tips and stories from giftsnmoments.',
};

interface Props {
  searchParams: Promise<{ page?: string }>;
}

const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export default async function BlogPage({ searchParams }: Props) {
  const page = Math.max(1, Math.min(500, Number.parseInt((await searchParams).page ?? '1', 10) || 1));
  const listing = await listContentPages('blog', page, PAGE_SIZE);
  const pages = Math.max(1, Math.ceil((listing?.total ?? 0) / PAGE_SIZE));
  return (
    <div className="w-full bg-white px-4 lg:px-10 max-w-7xl mx-auto pb-12">
      <nav className="pt-4 text-sm text-slate-500" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-slate-900">Home</Link> <span aria-hidden="true">›</span>{' '}
        <span className="text-slate-900">Blog</span>
      </nav>
      <div className="pt-2.5 mb-6 flex items-baseline justify-between gap-4">
        <h1 className="font-semibold text-slate-900 text-[1.375rem] md:text-[1.75rem] leading-tight">Blog</h1>
        {listing ? <span className="text-sm text-slate-500 shrink-0">{listing.total} posts</span> : null}
      </div>
      {listing?.pages.length ? (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {listing.pages.map((post) => (
            <li key={post.slug}>
              <Link
                href={`/${post.slug.split('--').join('/')}`}
                className="flex h-full flex-col gap-2 rounded-2xl border border-slate-200 p-5 hover:border-slate-300 hover:shadow-sm transition-shadow"
              >
                {post.updatedAt ? <span className="text-xs text-slate-500">{dateFormat.format(new Date(post.updatedAt))}</span> : null}
                <span className="font-dmSans text-base font-semibold leading-snug text-slate-900">{post.title}</span>
                <span className="font-dmSans text-sm leading-6 text-slate-600 line-clamp-3">{post.excerpt}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-12 text-center text-slate-500">No posts yet.</p>
      )}
      <Pagination basePath="/blog" page={page} pages={pages} />
    </div>
  );
}
