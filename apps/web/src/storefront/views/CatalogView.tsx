import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { FACET_PARAMS, type FacetGroup, type FacetId } from '@gnm/shared';
import { getCollection, listingParams, StorefrontNotFound, type CollectionPage, type ListingQuery } from '../../lib/catalog';
import { contentSlugFromPath, findContentPage, findRedirect, sanitizeCmsHtml } from '../../lib/content';
import { localePath, t, type Locale } from '../../lib/i18n';
import { currentMarket } from '../../lib/market-server';
import { FilterSidebar, type FilterLabels } from '../FilterSidebar';
import { Pagination, ProductGrid } from '../ProductGrid';

const PAGE_SIZE = 48;
const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function catalogPath(segments: string[]): string | null {
  const decoded = segments.map((segment) => decodeURIComponent(segment).toLowerCase());
  return decoded.every((segment) => SEGMENT.test(segment)) ? `/${decoded.join('/')}` : null;
}

async function loadCollection(path: string, page: number, locale: Locale, query: ListingQuery = {}): Promise<CollectionPage | null> {
  try {
    return await getCollection(await currentMarket(), path, page, PAGE_SIZE, locale, query);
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

/** Applied filters as chips, each linking to the listing without it. */
function appliedFilters(groups: FacetGroup[], query: URLSearchParams, basePath: string) {
  const href = (params: URLSearchParams) => {
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };
  const chips: Array<{ key: string; label: string; href: string }> = [];
  for (const group of groups) {
    const key = FACET_PARAMS[group.id];
    if (group.type === 'range' && group.range && query.has(key)) {
      const without = new URLSearchParams(query);
      without.delete(key);
      chips.push({ key: `${key}`, label: `${group.range.selectedMin} - ${group.range.selectedMax}`, href: href(without) });
      continue;
    }
    const options = group.options.flatMap((option) => [option, ...(option.children ?? [])]);
    for (const option of options) {
      if (!option.selected) continue;
      const without = new URLSearchParams(query);
      const rest = without.getAll(key).filter((value) => value !== option.value);
      without.delete(key);
      for (const value of rest) without.append(key, value);
      chips.push({ key: `${key}:${option.value}`, label: option.label, href: href(without) });
    }
  }
  const cleared = new URLSearchParams(query);
  for (const key of Object.values(FACET_PARAMS)) cleared.delete(key);
  return { chips, clearAll: href(cleared) };
}

/** A category page, else a redirect, else a content page (content is English only for now). */
export async function CatalogView({ segments, page, locale, query = {} }: { segments: string[]; page: number; locale: Locale; query?: ListingQuery }) {
  const path = catalogPath(segments);
  if (!path) notFound();
  const text = t(locale);
  const [result, moved] = await Promise.all([loadCollection(path, page, locale, query), findRedirect(path)]);
  if (moved) (moved.statusCode === 301 ? permanentRedirect : redirect)(localePath(locale, moved.toPath));

  if (result) {
    const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
    const basePath = localePath(locale, path);
    const listing = listingParams(query);
    const groups = result.facets ?? [];
    const { chips, clearAll } = appliedFilters(groups, listing, basePath);
    const currency = result.products[0]?.variants[0]?.price.currency ?? 'AED';
    const labels: FilterLabels = {
      sortBy: text.sortBy,
      filters: text.filters,
      filter: text.filter,
      sort: text.sort,
      showLess: text.showLess,
      more: text.moreOptions(0).replace('0', '{count}'),
      close: text.close,
      showResults: text.showResults(result.total),
      sortOptions: text.sortOptions,
      facetLabels: text.facetLabels as Record<FacetId, string>,
    };
    return (
      <div className="w-full bg-white max-w-480 mx-auto" style={{ minHeight: 'calc(100vh - 126px)' }}>
        <div className="flex w-full gap-4 px-4 lg:px-10">
          {groups.length ? (
            <FilterSidebar
              groups={groups}
              sort={result.sort ?? 'relevance'}
              basePath={basePath}
              query={[...listing]}
              params={FACET_PARAMS}
              currency={currency}
              total={result.total}
              labels={labels}
            />
          ) : null}
          <div id="plp-products" className="flex-1 min-w-0 pb-8 scroll-mt-28">
            <div style={{ marginBottom: 24, paddingTop: 10 }}>
              <div style={{ marginBottom: 16 }}>
                <nav aria-label="Breadcrumb">
                  <span>
                    {/* Inline colour: the global `a { color: inherit }` rule outranks layered utilities. */}
                    <Link className="capitalize font-normal text-[0.75rem] lg:text-[0.875rem] xl:text-[0.875rem] 2xl:text-[0.875rem] leading-4 lg:leading-4.5 xl:leading-5 2xl:leading-5.5 tracking-[0px] align-middle text-slate-400 cursor-pointer" style={{ color: 'var(--color-slate-400, #90a1b9)' }} href={localePath(locale, '/')}>
                      {text.home}
                    </Link>
                    <span aria-hidden="true" className="inline-block rtl:rotate-180 text-slate-400"> &gt; </span>
                  </span>
                  <span className="capitalize font-normal text-[0.75rem] lg:text-[0.875rem] xl:text-[0.875rem] 2xl:text-[0.875rem] leading-4 md:leading-4 lg:leading-4.5 xl:leading-5 2xl:leading-5.5 tracking-[0px] align-middle text-[#444444]">
                    {result.collection.title}
                  </span>
                </nav>
              </div>
              {chips.length ? (
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {chips.map((chip) => (
                    <Link
                      key={chip.key}
                      href={chip.href}
                      scroll={false}
                      aria-label={text.removeFilter(chip.label)}
                      className="inline-flex items-center gap-2 rounded-full border border-lime-700 bg-lime-50 px-4 py-2 text-[0.875rem] lg:text-[1rem] text-lime-800"
                      style={{ color: 'var(--color-lime-800, #474b00)' }}
                    >
                      {chip.label}
                      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256" aria-hidden="true" className="text-slate-400">
                        <path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
                      </svg>
                    </Link>
                  ))}
                  {chips.length > 1 ? (
                    <Link href={clearAll} scroll={false} className="text-sm text-lime-600 px-2" style={{ color: 'var(--color-lime-600, #646800)' }}>
                      {text.clearAll}
                    </Link>
                  ) : null}
                </div>
              ) : null}
              <div style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
                <h1 style={{ margin: 0, color: 'rgb(54, 65, 82)', fontWeight: 600, fontSize: 22, lineHeight: '32px', letterSpacing: '-0.03em' }}>{result.collection.title}</h1>
                <span style={{ color: 'rgb(100, 116, 139)' }}>•</span>
                <span style={{ color: 'rgb(100, 116, 139)', fontWeight: 400, fontSize: 20, lineHeight: '32px', letterSpacing: '-0.03em' }}>{result.total}</span>
              </div>
            </div>
            {result.products.length ? (
              <ProductGrid products={result.products} locale={locale} />
            ) : (
              <p className="py-12 text-center text-slate-500">{chips.length ? text.noMatches : text.noProducts}</p>
            )}
            <Pagination basePath={basePath} page={page} pages={pages} query={[...listing]} locale={locale} />
          </div>
        </div>
        {result.collection.description ? (
          <p className="font-dmSans px-4 lg:px-10 pb-20 lg:pb-6 text-slate-700 max-w-3xl">{result.collection.description}</p>
        ) : null}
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
