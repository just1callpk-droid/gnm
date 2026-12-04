import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { getCollection, StorefrontNotFound, type CollectionPage } from '../../lib/catalog';
import { contentSlugFromPath, findContentPage, findRedirect, sanitizeCmsHtml } from '../../lib/content';
import { localePath, t, type Locale } from '../../lib/i18n';
import { currentMarket } from '../../lib/market-server';
import { Pagination, ProductGrid } from '../ProductGrid';

const PAGE_SIZE = 48;
const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function catalogPath(segments: string[]): string | null {
  const decoded = segments.map((segment) => decodeURIComponent(segment).toLowerCase());
  return decoded.every((segment) => SEGMENT.test(segment)) ? `/${decoded.join('/')}` : null;
}

async function loadCollection(path: string, page: number, locale: Locale): Promise<CollectionPage | null> {
  try {
    return await getCollection(await currentMarket(), path, page, PAGE_SIZE, locale);
  } catch (error) {
    if (error instanceof StorefrontNotFound) return null;
    throw error;
  }
}

export async function catalogMetadata(segments: string[], locale: Locale): Promise<Metadata> {
  const path = catalogPath(segments);
  if (!path) return {};
  const result = await loadCollection(path, 1, locale);
  if (result) return { title: `${result.collection.title} | giftsnmoments`, description: result.collection.description };
  const page = await findContentPage(contentSlugFromPath(path));
  return page ? { title: `${page.seoTitle ?? page.title} | giftsnmoments`, description: page.seoDescription ?? '' } : {};
}

/** A category page, else a redirect, else a content page (content is English only for now). */
export async function CatalogView({ segments, page, locale }: { segments: string[]; page: number; locale: Locale }) {
  const path = catalogPath(segments);
  if (!path) notFound();
  const text = t(locale);
  const [result, moved] = await Promise.all([loadCollection(path, page, locale), findRedirect(path)]);
  if (moved) (moved.statusCode === 301 ? permanentRedirect : redirect)(localePath(locale, moved.toPath));

  if (result) {
    const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
    return (
      <div className="w-full bg-white px-4 lg:px-10 max-w-480 mx-auto">
        <div className="flex-1 min-w-0 pb-8">
          <nav className="pt-4 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link href={localePath(locale, '/')} className="hover:text-slate-900">{text.home}</Link> <span aria-hidden="true" className="inline-block rtl:rotate-180">›</span>{' '}
            <span className="text-slate-900">{result.collection.title}</span>
          </nav>
          <div className="mb-3 md:mb-6 pt-2.5 flex items-baseline justify-between gap-4">
            <h1 className="font-semibold text-slate-900 text-[1.375rem] md:text-[1.75rem] leading-tight">{result.collection.title}</h1>
            <span className="text-sm text-slate-500 shrink-0">{text.products(result.total)}</span>
          </div>
          {result.products.length ? <ProductGrid products={result.products} locale={locale} /> : <p className="py-12 text-center text-slate-500">{text.noProducts}</p>}
          <Pagination basePath={localePath(locale, path)} page={page} pages={pages} locale={locale} />
          {result.collection.description ? (
            <p className="font-dmSans pb-6 text-slate-700 max-w-3xl">{result.collection.description}</p>
          ) : null}
        </div>
      </div>
    );
  }

  const content = await findContentPage(contentSlugFromPath(path));
  if (!content) notFound();
  const html = sanitizeCmsHtml(content.body);
  // Imported pages carry their own layout and heading; pages written in the admin get ours.
  if (/<h1[\s>]/i.test(html)) return <div className="w-full bg-white" dangerouslySetInnerHTML={{ __html: html }} />;
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 font-dmSans text-slate-700">
      <h1 className="mb-6 text-[1.75rem] font-semibold text-slate-900">{content.title}</h1>
      <div className="store-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
